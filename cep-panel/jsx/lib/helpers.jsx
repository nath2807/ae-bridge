// Shared ExtendScript helpers for AE Bridge

(function () {
    function findComp(ref) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }
        if (ref) {
            if (ref.compId !== undefined && ref.compId !== null && ref.compId !== "") {
                var targetId = Number(ref.compId);
                for (var i = 1; i <= app.project.numItems; i++) {
                    var item = app.project.items[i];
                    if (item instanceof CompItem && item.id === targetId) {
                        return item;
                    }
                }
                throw new Error("Composition with ID " + targetId + " not found.");
            }
            if (ref.compName !== undefined && ref.compName !== null && ref.compName !== "") {
                var targetName = String(ref.compName);
                for (var j = 1; j <= app.project.numItems; j++) {
                    var cItem = app.project.items[j];
                    if (cItem instanceof CompItem && cItem.name === targetName) {
                        return cItem;
                    }
                }
                throw new Error("Composition named '" + targetName + "' not found.");
            }
        }
        var active = app.project.activeItem;
        if (active && active instanceof CompItem) {
            return active;
        }
        throw new Error("No composition specified and no active composition is selected in After Effects.");
    }

    function findLayer(comp, ref) {
        if (!comp || !(comp instanceof CompItem)) {
            throw new Error("Invalid composition provided to findLayer.");
        }
        if (!ref) {
            throw new Error("Layer reference is missing.");
        }
        if (ref.layerIndex !== undefined && ref.layerIndex !== null && ref.layerIndex !== "") {
            var idx = Number(ref.layerIndex);
            if (idx >= 1 && idx <= comp.numLayers) {
                return comp.layer(idx);
            }
            throw new Error("Layer index " + idx + " out of range (1-" + comp.numLayers + ") in comp '" + comp.name + "'.");
        }
        if (ref.layerName !== undefined && ref.layerName !== null && ref.layerName !== "") {
            var targetName = String(ref.layerName);
            for (var i = 1; i <= comp.numLayers; i++) {
                var l = comp.layer(i);
                if (l.name === targetName) {
                    return l;
                }
            }
            throw new Error("Layer named '" + targetName + "' not found in comp '" + comp.name + "'.");
        }
        throw new Error("Invalid layer reference: must specify layerIndex or layerName.");
    }

    function toColor(value) {
        if (value === null || value === undefined) {
            throw new Error("No color value provided.");
        }
        if (typeof value === "string") {
            var hex = value.replace(/^#/, "");
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            }
            if (hex.length !== 6) {
                throw new Error("Invalid hex color string: '" + value + "'. Expected #RRGGBB or #RGB.");
            }
            var rHex = parseInt(hex.substring(0, 2), 16) / 255.0;
            var gHex = parseInt(hex.substring(2, 4), 16) / 255.0;
            var bHex = parseInt(hex.substring(4, 6), 16) / 255.0;
            return [rHex, gHex, bHex];
        }
        if (value instanceof Array || (typeof value === "object" && typeof value.length === "number")) {
            if (value.length < 3) {
                throw new Error("Color array must contain 3 elements [r, g, b]. Received length: " + value.length);
            }
            var r = Number(value[0]);
            var g = Number(value[1]);
            var b = Number(value[2]);
            if (r > 1.0 || g > 1.0 || b > 1.0) {
                r /= 255.0;
                g /= 255.0;
                b /= 255.0;
            }
            r = Math.max(0, Math.min(1, r));
            g = Math.max(0, Math.min(1, g));
            b = Math.max(0, Math.min(1, b));
            return [r, g, b];
        }
        throw new Error("Invalid color value format: " + value);
    }

    function getLayerType(layer) {
        if (layer instanceof CameraLayer) return "camera";
        if (layer instanceof LightLayer) return "light";
        if (layer instanceof ShapeLayer) return "shape";
        if (layer instanceof TextLayer) return "text";
        if (layer instanceof AVLayer) {
            if (layer.nullLayer) return "null";
            if (layer.adjustmentLayer) return "adjustment";
            if (layer.source) {
                if (layer.source instanceof CompItem) return "precomp";
                if (layer.source instanceof FootageItem) {
                    if (layer.source.mainSource && layer.source.mainSource instanceof SolidSource) {
                        return "solid";
                    }
                    return "footage";
                }
            }
            return "footage";
        }
        return "footage";
    }

    function isLayer3D(layer) {
        if (layer instanceof CameraLayer || layer instanceof LightLayer) {
            return true;
        }
        try {
            return !!layer.threeDLayer;
        } catch (e) {
            return false;
        }
    }

    function layerSummary(layer) {
        if (!layer) return null;
        return {
            index: layer.index,
            name: layer.name,
            type: getLayerType(layer),
            inPoint: layer.inPoint,
            outPoint: layer.outPoint,
            startTime: layer.startTime,
            enabled: !!layer.enabled,
            threeD: isLayer3D(layer),
            parentIndex: layer.parent ? layer.parent.index : null
        };
    }

    function withUndo(undoName, fn) {
        var bridge = (typeof $ !== "undefined" && $.global && $.global.aeBridge) ? $.global.aeBridge : null;
        var depth = (bridge && typeof bridge._undoDepth === "number") ? bridge._undoDepth : 0;
        if (bridge) {
            bridge._undoDepth = depth + 1;
        }
        if (depth === 0) {
            app.beginUndoGroup(undoName || "AE Bridge Action");
        }
        try {
            return fn();
        } finally {
            if (bridge) {
                bridge._undoDepth = Math.max(0, (bridge._undoDepth || 1) - 1);
            }
            if (depth === 0) {
                app.endUndoGroup();
            }
        }
    }

    var PROPERTY_SHORTCUTS = {
        "position": ["Transform", "Position"],
        "scale": ["Transform", "Scale"],
        "rotation": ["Transform", "Rotation"],
        "opacity": ["Transform", "Opacity"],
        "anchorpoint": ["Transform", "Anchor Point"],
        "xrotation": ["Transform", "X Rotation"],
        "yrotation": ["Transform", "Y Rotation"],
        "zrotation": ["Transform", "Z Rotation"],
        "orientation": ["Transform", "Orientation"]
    };

    function normalizePropertyPath(pathInput) {
        if (!pathInput) return [];
        if (typeof pathInput === "string") {
            var lower = pathInput.toLowerCase();
            if (PROPERTY_SHORTCUTS.hasOwnProperty(lower)) {
                return PROPERTY_SHORTCUTS[lower].slice(0);
            }
            return [pathInput];
        }
        if (pathInput instanceof Array || (typeof pathInput === "object" && typeof pathInput.length === "number")) {
            if (pathInput.length === 1 && typeof pathInput[0] === "string") {
                var l = pathInput[0].toLowerCase();
                if (PROPERTY_SHORTCUTS.hasOwnProperty(l)) {
                    return PROPERTY_SHORTCUTS[l].slice(0);
                }
            }
            var result = [];
            for (var i = 0; i < pathInput.length; i++) {
                result.push(String(pathInput[i]));
            }
            return result;
        }
        return [String(pathInput)];
    }

    function resolveProperty(layer, pathInput) {
        if (!layer) {
            throw new Error("No layer provided to resolveProperty.");
        }
        var path = normalizePropertyPath(pathInput);
        if (!path || path.length === 0) {
            throw new Error("Property path cannot be empty.");
        }

        var current = layer;
        for (var i = 0; i < path.length; i++) {
            var segment = path[i];
            if (!current || typeof current.property !== "function") {
                throw new Error("Cannot traverse into segment '" + segment + "': current item is not a property group.");
            }

            var next = null;
            // 1. Try direct lookup by name or matchName
            try {
                next = current.property(segment);
            } catch (e) {
                next = null;
            }

            // 2. Search children by name or matchName (case-insensitive fallback)
            if (!next && current.numProperties !== undefined) {
                for (var p = 1; p <= current.numProperties; p++) {
                    var child = current.property(p);
                    if (child) {
                        if (child.name === segment || child.matchName === segment ||
                            child.name.toLowerCase() === segment.toLowerCase() ||
                            child.matchName.toLowerCase() === segment.toLowerCase()) {
                            next = child;
                            break;
                        }
                    }
                }
            }

            if (!next) {
                var available = [];
                if (current.numProperties !== undefined) {
                    for (var a = 1; a <= current.numProperties; a++) {
                        var c = current.property(a);
                        if (c) {
                            available.push("'" + c.name + "' [" + c.matchName + "]");
                        }
                    }
                }
                var failedPath = path.slice(0, i + 1).join(" > ");
                throw new Error("Failed to resolve property segment '" + segment + "' in path '" + failedPath + "'. Available properties at this level: (" + available.join(", ") + ")");
            }

            current = next;
        }

        return current;
    }

    function cleanPath(p) {
        if (!p) return "";
        return String(p).replace(/\\/g, "/");
    }

    function findItem(ref) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }
        if (ref === null || ref === undefined) {
            throw new Error("Item reference is required.");
        }
        var targetId = null;
        var targetName = null;
        if (typeof ref === "number") {
            targetId = ref;
        } else if (typeof ref === "string") {
            targetName = ref;
        } else if (typeof ref === "object") {
            if (ref.itemId !== undefined && ref.itemId !== null) targetId = Number(ref.itemId);
            else if (ref.id !== undefined && ref.id !== null) targetId = Number(ref.id);
            else if (ref.itemName !== undefined && ref.itemName !== null) targetName = String(ref.itemName);
            else if (ref.name !== undefined && ref.name !== null) targetName = String(ref.name);
        }

        if (targetId !== null) {
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.items[i];
                if (it.id === targetId) return it;
            }
            throw new Error("Project item with ID " + targetId + " not found.");
        }
        if (targetName !== null) {
            for (var j = 1; j <= app.project.numItems; j++) {
                var it2 = app.project.items[j];
                if (it2.name === targetName) return it2;
            }
            throw new Error("Project item named '" + targetName + "' not found.");
        }
        throw new Error("Invalid item reference: must provide itemId or itemName.");
    }

    function findFolder(folderName, createIfMissing) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }
        if (!folderName) return app.project.rootFolder;
        var fName = String(folderName);
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.items[i];
            if (it instanceof FolderItem && it.name === fName) {
                return it;
            }
        }
        if (createIfMissing !== false) {
            return app.project.items.addFolder(fName);
        }
        return null;
    }

    function getPropertyValueTypeName(prop) {
        if (!prop || prop.propertyValueType === undefined || prop.propertyValueType === null) {
            return "UNKNOWN";
        }
        var vt = prop.propertyValueType;
        if (typeof PropertyValueType !== "undefined" && PropertyValueType) {
            if (PropertyValueType.NO_VALUE !== undefined && vt === PropertyValueType.NO_VALUE) return "NO_VALUE";
            if (PropertyValueType.CUSTOM_VALUE !== undefined && vt === PropertyValueType.CUSTOM_VALUE) return "CUSTOM_VALUE";
            if (PropertyValueType.LAYER_INDEX !== undefined && vt === PropertyValueType.LAYER_INDEX) return "LAYER_INDEX";
            if (PropertyValueType.MASK_INDEX !== undefined && vt === PropertyValueType.MASK_INDEX) return "MASK_INDEX";
            if (PropertyValueType.OneD !== undefined && vt === PropertyValueType.OneD) return "OneD";
            if (PropertyValueType.TwoD !== undefined && vt === PropertyValueType.TwoD) return "TwoD";
            if (PropertyValueType.TwoD_SPATIAL !== undefined && vt === PropertyValueType.TwoD_SPATIAL) return "TwoD_SPATIAL";
            if (PropertyValueType.ThreeD !== undefined && vt === PropertyValueType.ThreeD) return "ThreeD";
            if (PropertyValueType.ThreeD_SPATIAL !== undefined && vt === PropertyValueType.ThreeD_SPATIAL) return "ThreeD_SPATIAL";
            if (PropertyValueType.COLOR !== undefined && vt === PropertyValueType.COLOR) return "COLOR";
            if (PropertyValueType.SHAPE !== undefined && vt === PropertyValueType.SHAPE) return "SHAPE";
            if (PropertyValueType.TEXT_DOCUMENT !== undefined && vt === PropertyValueType.TEXT_DOCUMENT) return "TEXT_DOCUMENT";
            if (PropertyValueType.MARKER !== undefined && vt === PropertyValueType.MARKER) return "MARKER";
        }
        return String(vt);
    }

    function isUnreadablePropertyValueType(valueTypeName) {
        return valueTypeName === "CUSTOM_VALUE" || valueTypeName === "NO_VALUE";
    }

    function formatPropertyArrayValue(val) {
        var clean = [];
        for (var i = 0; i < val.length; i++) {
            clean.push(typeof val[i] === "number" ? Math.round(val[i] * 1000) / 1000 : val[i]);
        }
        return clean;
    }

    function readPropertyValueSafe(prop) {
        if (!prop || (typeof PropertyType !== "undefined" && prop.propertyType !== PropertyType.PROPERTY)) {
            return {
                value: null,
                unreadable: true,
                valueType: "NO_VALUE"
            };
        }

        var valueType = getPropertyValueTypeName(prop);
        if (isUnreadablePropertyValueType(valueType)) {
            return {
                value: null,
                unreadable: true,
                valueType: valueType
            };
        }

        try {
            var val = prop.value;
            if (valueType === "LAYER_INDEX" || valueType === "MASK_INDEX") {
                var idxNum = (val === null || val === undefined || val === "") ? 0 : Number(val);
                if (isNaN(idxNum) || idxNum < 0) idxNum = 0;
                return {
                    value: Math.round(idxNum),
                    unreadable: false,
                    valueType: valueType
                };
            }
            if (typeof val === "number" || typeof val === "string" || typeof val === "boolean") {
                return {
                    value: val,
                    unreadable: false,
                    valueType: valueType
                };
            }
            if (val instanceof Array || (val && typeof val === "object" && typeof val.length === "number")) {
                return {
                    value: formatPropertyArrayValue(val),
                    unreadable: false,
                    valueType: valueType
                };
            }
            return {
                value: null,
                unreadable: false,
                valueType: valueType
            };
        } catch (e) {
            return {
                value: null,
                unreadable: true,
                valueType: valueType
            };
        }
    }

    function coerceAndValidatePropertyValue(prop, rawValue, comp, layer) {
        var valueType = getPropertyValueTypeName(prop);

        if (isUnreadablePropertyValueType(valueType)) {
            var detailMsg = valueType === "CUSTOM_VALUE"
                ? "After Effects ExtendScript cannot read or write PropertyValueType.CUSTOM_VALUE properties (such as Curves, Levels Histogram, or Hue/Saturation custom UI controls). Save and apply an .ffx Animation Preset using ae_apply_preset instead."
                : "After Effects ExtendScript cannot read or write PropertyValueType.NO_VALUE properties (structural/header items with no value). Use ae_apply_preset if you need to apply complex preset state.";
            var err = new Error(
                "Unsupported property value type '" + valueType + "' for property '" + prop.name + "' (" + prop.matchName + "): " + detailMsg
            );
            err.name = "UnsupportedPropertyValueTypeError";
            err.code = "UNSUPPORTED_PROPERTY_VALUE_TYPE";
            err.valueType = valueType;
            err.propertyName = prop.name;
            err.matchName = prop.matchName;
            err.suggestion = "ae_apply_preset";
            throw err;
        }

        if (valueType === "LAYER_INDEX" || valueType === "MASK_INDEX") {
            var kind = valueType === "LAYER_INDEX" ? "layer" : "mask";
            var parsedIdx;
            if (rawValue === null || rawValue === undefined) {
                throw new Error(
                    valueType + " property '" + prop.name + "' requires a non-negative integer (0 = None, 1..N = 1-based " + kind + " index)."
                );
            }
            if (typeof rawValue === "boolean") {
                throw new Error(
                    valueType + " property '" + prop.name + "' requires an integer index (0 = None, 1..N = 1-based " + kind + " index), not a boolean."
                );
            }
            if (typeof rawValue === "string") {
                var trimmed = rawValue.replace(/^\s+|\s+$/g, "");
                if (trimmed.toLowerCase() === "none") {
                    parsedIdx = 0;
                } else if (/^\d+$/.test(trimmed)) {
                    parsedIdx = parseInt(trimmed, 10);
                } else {
                    throw new Error(
                        valueType + " property '" + prop.name + "' requires a non-negative integer (0 = None, 1..N = 1-based " + kind + " index). Received: '" + rawValue + "'."
                    );
                }
            } else if (typeof rawValue === "number") {
                if (isNaN(rawValue) || !isFinite(rawValue) || Math.floor(rawValue) !== rawValue || rawValue < 0) {
                    throw new Error(
                        valueType + " property '" + prop.name + "' requires a non-negative integer (0 = None, 1..N = 1-based " + kind + " index). Received: " + rawValue + "."
                    );
                }
                parsedIdx = rawValue;
            } else {
                throw new Error(
                    valueType + " property '" + prop.name + "' requires a non-negative integer (0 = None, 1..N = 1-based " + kind + " index)."
                );
            }

            if (valueType === "LAYER_INDEX" && comp && typeof comp.numLayers === "number" && parsedIdx > comp.numLayers) {
                throw new Error(
                    "Layer index " + parsedIdx + " out of range for LAYER_INDEX property '" + prop.name + "' (0 = None, 1-" + comp.numLayers + " in comp '" + comp.name + "')."
                );
            }
            if (valueType === "MASK_INDEX" && layer && typeof layer.property === "function") {
                var maskParade = null;
                try {
                    maskParade = layer.property("ADBE Mask Parade");
                } catch (e) {
                    maskParade = null;
                }
                if (maskParade && typeof maskParade.numProperties === "number" && parsedIdx > maskParade.numProperties) {
                    throw new Error(
                        "Mask index " + parsedIdx + " out of range for MASK_INDEX property '" + prop.name + "' (0 = None, 1-" + maskParade.numProperties + " on layer '" + layer.name + "')."
                    );
                }
            }

            return parsedIdx;
        }

        if (typeof rawValue === "string" && rawValue.charAt(0) === "#") {
            return toColor(rawValue);
        }
        if (valueType === "COLOR" && !(typeof rawValue === "number")) {
            return toColor(rawValue);
        }

        return rawValue;
    }

    function parseAeVersion(versionStr) {
        var raw = versionStr;
        if (raw === undefined || raw === null) {
            raw = (typeof app !== "undefined" && app && app.version) ? String(app.version) : "";
        } else {
            raw = String(raw);
        }
        var match = raw.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
        if (!match) {
            return null;
        }
        return {
            major: parseInt(match[1], 10),
            minor: match[2] !== undefined ? parseInt(match[2], 10) : 0,
            patch: match[3] !== undefined ? parseInt(match[3], 10) : 0,
            raw: raw
        };
    }

    function aeVersionAtLeast(major, minor, patch, versionStr) {
        var parsed = parseAeVersion(versionStr);
        if (!parsed) {
            return null;
        }
        var reqMajor = Number(major) || 0;
        var reqMinor = Number(minor) || 0;
        var reqPatch = Number(patch) || 0;
        if (parsed.major !== reqMajor) return parsed.major > reqMajor;
        if (parsed.minor !== reqMinor) return parsed.minor > reqMinor;
        return parsed.patch >= reqPatch;
    }

    function isSpatialProperty(prop) {
        if (!prop) return false;
        if (prop.isSpatial === true) return true;
        if (typeof PropertyValueType !== "undefined" && prop.propertyValueType !== undefined) {
            if (prop.propertyValueType === PropertyValueType.TwoD_SPATIAL ||
                prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL) {
                return true;
            }
        }
        return false;
    }

    /**
     * Compare an expected written value against the actual value read back from AE DOM.
     * Supports numbers (with tolerance), arrays (element-wise), booleans, and strings.
     */
    function valuesMatchWithTolerance(expected, actual, tol) {
        var eps = (tol !== undefined && tol !== null) ? Number(tol) : 0.01;
        if (expected === actual) return true;
        if (typeof expected === "number" && typeof actual === "number") {
            if (isNaN(expected) && isNaN(actual)) return true;
            return Math.abs(expected - actual) <= eps;
        }
        if (typeof expected === "boolean" && typeof actual === "boolean") {
            return expected === actual;
        }
        if (expected instanceof Array && actual instanceof Array) {
            var len = Math.min(expected.length, actual.length);
            if (expected.length === 0 && actual.length === 0) return true;
            if (len === 0) return false;
            for (var i = 0; i < len; i++) {
                if (!valuesMatchWithTolerance(expected[i], actual[i], eps)) return false;
            }
            return true;
        }
        return String(expected) === String(actual);
    }

    /**
     * Build a standardized verify-after-write result block:
     * { ok: boolean, checked: number, mismatches: Array<{ field, expected, actual, reason }> }
     */
    function buildVerificationBlock(checks) {
        var mismatches = [];
        var list = checks || [];
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c) continue;
            var passed = (c.passed !== undefined)
                ? !!c.passed
                : valuesMatchWithTolerance(c.expected, c.actual, c.tolerance);
            if (!passed) {
                mismatches.push({
                    field: String(c.field || "value"),
                    expected: c.expected,
                    actual: c.actual,
                    reason: String(c.reason || "Read-back value differed from requested value (possibly clamped or rejected by After Effects).")
                });
            }
        }
        return {
            ok: mismatches.length === 0,
            checked: list.length,
            mismatches: mismatches
        };
    }

    // Export globally for ExtendScript evaluation
    $.global.findComp = findComp;
    $.global.findLayer = findLayer;
    $.global.findItem = findItem;
    $.global.findFolder = findFolder;
    $.global.cleanPath = cleanPath;
    $.global.toColor = toColor;
    $.global.layerSummary = layerSummary;
    $.global.getLayerType = getLayerType;
    $.global.isLayer3D = isLayer3D;
    $.global.withUndo = withUndo;
    $.global.normalizePropertyPath = normalizePropertyPath;
    $.global.resolveProperty = resolveProperty;
    $.global.getPropertyValueTypeName = getPropertyValueTypeName;
    $.global.isUnreadablePropertyValueType = isUnreadablePropertyValueType;
    $.global.readPropertyValueSafe = readPropertyValueSafe;
    $.global.coerceAndValidatePropertyValue = coerceAndValidatePropertyValue;
    $.global.parseAeVersion = parseAeVersion;
    $.global.aeVersionAtLeast = aeVersionAtLeast;
    $.global.isSpatialProperty = isSpatialProperty;
    $.global.valuesMatchWithTolerance = valuesMatchWithTolerance;
    $.global.buildVerificationBlock = buildVerificationBlock;

    if ($.global.aeBridge) {
        $.global.aeBridge.findComp = findComp;
        $.global.aeBridge.findLayer = findLayer;
        $.global.aeBridge.findItem = findItem;
        $.global.aeBridge.findFolder = findFolder;
        $.global.aeBridge.cleanPath = cleanPath;
        $.global.aeBridge.toColor = toColor;
        $.global.aeBridge.layerSummary = layerSummary;
        $.global.aeBridge.getLayerType = getLayerType;
        $.global.aeBridge.isLayer3D = isLayer3D;
        $.global.aeBridge.withUndo = withUndo;
        $.global.aeBridge.normalizePropertyPath = normalizePropertyPath;
        $.global.aeBridge.resolveProperty = resolveProperty;
        $.global.aeBridge.getPropertyValueTypeName = getPropertyValueTypeName;
        $.global.aeBridge.isUnreadablePropertyValueType = isUnreadablePropertyValueType;
        $.global.aeBridge.readPropertyValueSafe = readPropertyValueSafe;
        $.global.aeBridge.coerceAndValidatePropertyValue = coerceAndValidatePropertyValue;
        $.global.aeBridge.parseAeVersion = parseAeVersion;
        $.global.aeBridge.aeVersionAtLeast = aeVersionAtLeast;
        $.global.aeBridge.isSpatialProperty = isSpatialProperty;
        $.global.aeBridge.valuesMatchWithTolerance = valuesMatchWithTolerance;
        $.global.aeBridge.buildVerificationBlock = buildVerificationBlock;
    }
})();
