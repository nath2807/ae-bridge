/*
 * Shared Protocol v2 Client (v2.6.0)
 * Transport-independent helpers shared byte-identically by:
 *   - shared/protocolClient.js
 *   - cep-panel/lib/protocolClient.js
 *   - uxp-plugin/src/protocolClient.js
 *
 * Security invariants:
 *   - Pure ES5-compatible UMD module (runs in CEP Chromium, UXP V8, and Node.js)
 *   - Strict method name allowlist: /^[A-Za-z0-9_]+$/
 *   - Zero eval, zero DOM markup injection
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.AeBridgeProtocol = factory();
    }
}(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this), function () {
    "use strict";

    var PROTOCOL_VERSION = 2;
    var METHOD_RE = /^[A-Za-z0-9_]+$/;

    function isValidMethodName(method) {
        return typeof method === "string" && METHOD_RE.test(method);
    }

    function buildAuthMessage(opts) {
        opts = opts || {};
        return {
            type: "auth",
            token: String(opts.token || ""),
            protocolVersion: PROTOCOL_VERSION,
            panelVersion: String(opts.panelVersion || "2.6.0"),
            engine: opts.engine === "UXP" ? "UXP" : "CEP",
            capabilities: Array.isArray(opts.capabilities) ? opts.capabilities.slice() : [],
            supportedMethods: Array.isArray(opts.supportedMethods) ? opts.supportedMethods.slice() : ["*"]
        };
    }

    function buildPairRequestMessage(opts) {
        opts = opts || {};
        return {
            type: "pair_request",
            code: String(opts.code || "").trim(),
            protocolVersion: PROTOCOL_VERSION,
            panelVersion: String(opts.panelVersion || "2.6.0"),
            engine: opts.engine === "CEP" ? "CEP" : "UXP",
            hostLabel: opts.hostLabel ? String(opts.hostLabel) : undefined,
            capabilities: Array.isArray(opts.capabilities) ? opts.capabilities.slice() : [],
            supportedMethods: Array.isArray(opts.supportedMethods) ? opts.supportedMethods.slice() : []
        };
    }

    function buildHeartbeatPong(opts) {
        opts = opts || {};
        return {
            type: "heartbeat_pong",
            timestamp: typeof opts.timestamp === "number" ? opts.timestamp : Date.now(),
            aeBusy: Boolean(opts.aeBusy),
            activeMethod: opts.activeMethod || null,
            busyForMs: typeof opts.busyForMs === "number" ? opts.busyForMs : 0
        };
    }

    function buildApprovalDecision(approvalId, decision) {
        return {
            type: "render_approval_decision",
            approvalId: String(approvalId || ""),
            decision: decision === "approved" ? "approved" : "denied"
        };
    }

    function buildCallResponse(opts) {
        opts = opts || {};
        var msg = {
            id: opts.id,
            ok: Boolean(opts.ok)
        };
        if (opts.ok) {
            msg.result = opts.result;
        } else {
            msg.error = opts.error || "Host execution failed";
            if (opts.errorName) msg.errorName = opts.errorName;
            if (typeof opts.line === "number") msg.line = opts.line;
            if (opts.file) msg.file = opts.file;
            if (opts.stack) msg.stack = opts.stack;
        }
        return msg;
    }

    function computeReconnectDelay(currentDelay, maxDelay) {
        var base = typeof currentDelay === "number" && currentDelay > 0 ? currentDelay : 500;
        var cap = typeof maxDelay === "number" && maxDelay > 0 ? maxDelay : 5000;
        var jitter = 0.8 + Math.random() * 0.4;
        return {
            delayMs: Math.round(base * jitter),
            nextBaseMs: Math.min(cap, base * 2)
        };
    }

    /**
     * Routes an incoming Protocol v2 JSON frame to strongly typed callbacks.
     * Returns true if the message was handled as a control/system frame, false if it is a command call.
     */
    function handleIncomingFrame(data, handlers) {
        if (!data || typeof data !== "object") return true;
        handlers = handlers || {};

        if (data.type === "auth_ok") {
            if (handlers.onAuthOk) handlers.onAuthOk(data);
            return true;
        }
        if (data.type === "auth_failed") {
            if (handlers.onAuthFailed) handlers.onAuthFailed(data);
            return true;
        }
        if (data.type === "pair_ok") {
            if (handlers.onPairOk) handlers.onPairOk(data);
            return true;
        }
        if (data.type === "pair_failed") {
            if (handlers.onPairFailed) handlers.onPairFailed(data);
            return true;
        }
        if (data.type === "heartbeat_ping") {
            if (handlers.onHeartbeatPing) handlers.onHeartbeatPing(data);
            return true;
        }
        if (
            data.type === "render_approval_event" ||
            data.type === "render_approval_sync" ||
            data.type === "render_approval_ack"
        ) {
            if (handlers.onApprovalUpdate) handlers.onApprovalUpdate(data);
            return true;
        }
        if (data.type === "preview_budget_event") {
            if (handlers.onBudgetUpdate) handlers.onBudgetUpdate(data);
            return true;
        }
        if (data.type === "pairing_code_event") {
            if (handlers.onPairingCode) handlers.onPairingCode(data);
            return true;
        }
        if (data.id && data.method) {
            if (handlers.onCommand) handlers.onCommand(data);
            return false;
        }
        return true;
    }

    return {
        PROTOCOL_VERSION: PROTOCOL_VERSION,
        isValidMethodName: isValidMethodName,
        buildAuthMessage: buildAuthMessage,
        buildPairRequestMessage: buildPairRequestMessage,
        buildHeartbeatPong: buildHeartbeatPong,
        buildApprovalDecision: buildApprovalDecision,
        buildCallResponse: buildCallResponse,
        computeReconnectDelay: computeReconnectDelay,
        handleIncomingFrame: handleIncomingFrame
    };
}));
