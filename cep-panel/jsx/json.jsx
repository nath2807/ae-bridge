// Strict zero-eval JSON serializer and recursive-descent parser for ExtendScript (ECMAScript 3)

function aeEscapeString(str) {
    var out = "";
    for (var i = 0; i < str.length; i++) {
        var ch = str.charAt(i);
        var code = str.charCodeAt(i);
        if (ch === '"') {
            out += '\\"';
        } else if (ch === '\\') {
            out += '\\\\';
        } else if (ch === '\b') {
            out += '\\b';
        } else if (ch === '\f') {
            out += '\\f';
        } else if (ch === '\n') {
            out += '\\n';
        } else if (ch === '\r') {
            out += '\\r';
        } else if (ch === '\t') {
            out += '\\t';
        } else if (code < 32 || code >= 127) {
            var hex = code.toString(16);
            while (hex.length < 4) hex = "0" + hex;
            out += "\\u" + hex;
        } else {
            out += ch;
        }
    }
    return '"' + out + '"';
}

function aeStringify(value, depth) {
    if (depth === undefined) depth = 0;
    if (depth > 20) return "null";

    if (value === null || value === undefined) {
        return "null";
    }

    var t = typeof value;
    if (t === "boolean") {
        return value ? "true" : "false";
    }
    if (t === "number") {
        if (isNaN(value) || !isFinite(value)) {
            return "null";
        }
        return String(value);
    }
    if (t === "string") {
        return aeEscapeString(value);
    }
    if (t === "function") {
        return undefined;
    }

    if (value instanceof Array || Object.prototype.toString.call(value) === "[object Array]") {
        var items = [];
        for (var i = 0; i < value.length; i++) {
            var itemStr = aeStringify(value[i], depth + 1);
            items.push(itemStr === undefined ? "null" : itemStr);
        }
        return "[" + items.join(",") + "]";
    }

    if (t === "object") {
        var entries = [];
        for (var key in value) {
            if (value.hasOwnProperty(key)) {
                var valStr = aeStringify(value[key], depth + 1);
                if (valStr !== undefined) {
                    entries.push(aeEscapeString(String(key)) + ":" + valStr);
                }
            }
        }
        return "{" + entries.join(",") + "}";
    }

    return "null";
}

function aeParse(str) {
    if (typeof str !== "string") {
        throw new Error("ExtendScript JSON parse error: input must be a string.");
    }

    var pos = 0;
    var len = str.length;
    var MAX_DEPTH = 128;

    function fail(msg) {
        throw new Error("ExtendScript JSON parse error at position " + pos + ": " + msg);
    }

    function skipWS() {
        while (pos < len) {
            var c = str.charCodeAt(pos);
            if (c === 32 || c === 9 || c === 10 || c === 13) {
                pos++;
            } else {
                break;
            }
        }
    }

    function parseString() {
        if (str.charAt(pos) !== '"') fail("Expected '\"'");
        pos++;
        var out = "";
        while (pos < len) {
            var ch = str.charAt(pos++);
            if (ch === '"') {
                return out;
            }
            if (ch === '\\') {
                if (pos >= len) fail("Unterminated escape sequence");
                var esc = str.charAt(pos++);
                if (esc === '"') out += '"';
                else if (esc === '\\') out += '\\';
                else if (esc === '/') out += '/';
                else if (esc === 'b') out += '\b';
                else if (esc === 'f') out += '\f';
                else if (esc === 'n') out += '\n';
                else if (esc === 'r') out += '\r';
                else if (esc === 't') out += '\t';
                else if (esc === 'u') {
                    if (pos + 4 > len) fail("Invalid unicode escape");
                    var hex = str.substring(pos, pos + 4);
                    if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Invalid unicode hex '" + hex + "'");
                    out += String.fromCharCode(parseInt(hex, 16));
                    pos += 4;
                } else {
                    fail("Invalid escape character '\\" + esc + "'");
                }
            } else {
                var code = ch.charCodeAt(0);
                if (code < 32) fail("Unescaped control character in string");
                out += ch;
            }
        }
        fail("Unterminated string");
    }

    function parseNumber() {
        var start = pos;
        if (str.charAt(pos) === '-') pos++;
        if (pos >= len) fail("Invalid number");

        if (str.charAt(pos) === '0') {
            pos++;
        } else if (str.charAt(pos) >= '1' && str.charAt(pos) <= '9') {
            while (pos < len && str.charAt(pos) >= '0' && str.charAt(pos) <= '9') {
                pos++;
            }
        } else {
            fail("Invalid number");
        }

        if (pos < len && str.charAt(pos) === '.') {
            pos++;
            if (pos >= len || str.charAt(pos) < '0' || str.charAt(pos) > '9') {
                fail("Invalid fractional number");
            }
            while (pos < len && str.charAt(pos) >= '0' && str.charAt(pos) <= '9') {
                pos++;
            }
        }

        if (pos < len && (str.charAt(pos) === 'e' || str.charAt(pos) === 'E')) {
            pos++;
            if (pos < len && (str.charAt(pos) === '+' || str.charAt(pos) === '-')) {
                pos++;
            }
            if (pos >= len || str.charAt(pos) < '0' || str.charAt(pos) > '9') {
                fail("Invalid exponent");
            }
            while (pos < len && str.charAt(pos) >= '0' && str.charAt(pos) <= '9') {
                pos++;
            }
        }

        var numStr = str.substring(start, pos);
        var num = Number(numStr);
        if (!isFinite(num)) fail("Non-finite number '" + numStr + "'");
        return num;
    }

    function parseArray(depth) {
        if (depth > MAX_DEPTH) fail("Maximum nesting depth exceeded");
        pos++; // skip '['
        skipWS();
        var arr = [];
        if (pos < len && str.charAt(pos) === ']') {
            pos++;
            return arr;
        }
        while (pos < len) {
            arr.push(parseValue(depth + 1));
            skipWS();
            if (pos >= len) fail("Unterminated array");
            var sep = str.charAt(pos);
            if (sep === ']') {
                pos++;
                return arr;
            }
            if (sep !== ',') fail("Expected ',' or ']' in array");
            pos++;
            skipWS();
        }
        fail("Unterminated array");
    }

    function parseObject(depth) {
        if (depth > MAX_DEPTH) fail("Maximum nesting depth exceeded");
        pos++; // skip '{'
        skipWS();
        var obj = {};
        if (pos < len && str.charAt(pos) === '}') {
            pos++;
            return obj;
        }
        while (pos < len) {
            skipWS();
            if (str.charAt(pos) !== '"') fail("Expected string key in object");
            var key = parseString();
            skipWS();
            if (str.charAt(pos) !== ':') fail("Expected ':' after object key");
            pos++;
            var val = parseValue(depth + 1);
            // Prevent prototype pollution keys from mutating built-in prototypes
            if (key !== "__proto__" && key !== "constructor" && key !== "prototype") {
                obj[key] = val;
            }
            skipWS();
            if (pos >= len) fail("Unterminated object");
            var sep = str.charAt(pos);
            if (sep === '}') {
                pos++;
                return obj;
            }
            if (sep !== ',') fail("Expected ',' or '}' in object");
            pos++;
        }
        fail("Unterminated object");
    }

    function parseValue(depth) {
        skipWS();
        if (pos >= len) fail("Unexpected end of JSON input");
        var ch = str.charAt(pos);
        if (ch === '"') return parseString();
        if (ch === '{') return parseObject(depth);
        if (ch === '[') return parseArray(depth);
        if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber();
        if (str.substring(pos, pos + 4) === "true") {
            pos += 4;
            return true;
        }
        if (str.substring(pos, pos + 5) === "false") {
            pos += 5;
            return false;
        }
        if (str.substring(pos, pos + 4) === "null") {
            pos += 4;
            return null;
        }
        fail("Unexpected token '" + ch + "'");
    }

    var result = parseValue(0);
    skipWS();
    if (pos !== len) {
        fail("Unexpected trailing characters");
    }
    return result;
}

if (typeof $ !== "undefined" && $.global) {
    $.global.aeStringify = aeStringify;
    $.global.aeParse = aeParse;
}
