/*
 * AE Bridge UXP Control Room Panel (Track C — v2.6.0)
 *
 * Connects to the same ae-bridge server as the CEP panel over Protocol v2 WebSocket.
 * Features:
 *   - Runtime capability probe of `require("aftereffects")` (L0-L5 parity detection)
 *   - 6-digit secure pairing (`pair_request`) with sandboxed session token storage
 *   - Shared Render Approval Banner & Preview Budget chip (syncs across CEP & UXP)
 *   - Safe DOM creation everywhere (zero unsafe markup assignment)
 */
(function () {
    "use strict";

    var PANEL_VERSION = "3.0.0";
    var STORAGE_TOKEN_KEY = "ae_bridge_uxp_session_token_v2";
    var MAX_LOGS = 40;
    var Protocol = typeof AeBridgeProtocol !== "undefined"
        ? AeBridgeProtocol
        : (typeof require === "function" ? require("./protocolClient.js") : null);

    var wsPort = 8765;
    var httpPort = 8767;
    var wsUrl = "ws://127.0.0.1:" + wsPort;

    var statusEl = document.getElementById("status");
    var statusDotEl = document.getElementById("status-dot");
    var logEl = document.getElementById("log");
    var logFilterEl = document.getElementById("log-filter");
    var pairPanelEl = document.getElementById("pair-panel");
    var pairCodeInputEl = document.getElementById("pair-code-input");
    var pairHintEl = document.getElementById("pair-hint");
    var approvalBannerEl = document.getElementById("approval-banner");
    var approvalsListEl = document.getElementById("approvals-list");
    var budgetBarEl = document.getElementById("budget-bar");
    var budgetLabelEl = document.getElementById("budget-label");
    var budgetChipEl = document.getElementById("budget-chip");
    var jobsListEl = document.getElementById("jobs-list");
    var cpListEl = document.getElementById("checkpoints-list");
    var cpLabelEl = document.getElementById("cp-label");
    var metaWsUrlEl = document.getElementById("meta-ws-url");
    var metaParityEl = document.getElementById("meta-parity-level");
    var metaTokenEl = document.getElementById("meta-token-state");

    var ws = null;
    var isAuthenticated = false;
    var reconnectDelay = 500;
    var commandLogs = [];
    var pendingApprovals = [];
    var activeBudgets = [];
    var activeTab = "live";
    var activeBusyMethod = null;
    var activeBusyStartedAt = 0;

    if (metaWsUrlEl) metaWsUrlEl.textContent = wsUrl;

    // ---- Runtime UXP After Effects API Probe ----
    var aeHostApi = null;
    var uxpCoreApi = null;
    var runtimeProbe = {
        hasAfterEffectsModule: false,
        hasExecuteAsModal: false,
        hasExtendScriptBridge: false,
        parityLevel: "L0",
        supportedMethods: ["ping", "ae_ping", "getProjectInfo", "ae_get_project_info", "ae_list_comps", "ae_list_layers"]
    };

    function probeAfterEffectsUxpRuntime() {
        aeHostApi = null;
        uxpCoreApi = null;
        try {
            if (typeof require === "function") {
                aeHostApi = require("aftereffects");
            }
        } catch (e) {
            aeHostApi = null;
        }
        try {
            if (typeof require === "function") {
                uxpCoreApi = require("uxp");
            }
        } catch (e2) {
            uxpCoreApi = null;
        }

        var hasAe = Boolean(aeHostApi && aeHostApi.app);
        var hasModal = Boolean(
            (aeHostApi && typeof aeHostApi.executeAsModal === "function") ||
            (aeHostApi && aeHostApi.core && typeof aeHostApi.core.executeAsModal === "function")
        );
        var hasJsx = Boolean(
            aeHostApi &&
            (typeof aeHostApi.evalExtendScript === "function" ||
                (aeHostApi.app && typeof aeHostApi.app.evalExtendScript === "function"))
        );

        var supported = ["ping", "ae_ping", "getProjectInfo", "ae_get_project_info"];
        var level = "L0";
        if (hasAe) {
            level = "L1";
            supported = supported.concat(["ae_list_comps", "ae_get_comp", "ae_list_layers", "ae_list_fonts", "ae_audit_comp"]);
            if (hasModal) {
                level = "L2";
                supported = supported.concat(["ae_create_comp", "ae_add_solid", "ae_add_text", "ae_set_transform"]);
            }
        }
        if (hasJsx) {
            level = "L5 (JSX Bridge)";
            supported = ["*"];
        }

        runtimeProbe = {
            hasAfterEffectsModule: hasAe,
            hasExecuteAsModal: hasModal,
            hasExtendScriptBridge: hasJsx,
            parityLevel: level,
            supportedMethods: supported
        };

        if (metaParityEl) {
            metaParityEl.textContent = level + (hasAe ? " (AE API live)" : " (Sandbox/Mock)");
        }
        return runtimeProbe;
    }

    function runInModal(title, fn) {
        if (aeHostApi && typeof aeHostApi.executeAsModal === "function") {
            return aeHostApi.executeAsModal(fn, { commandName: title });
        }
        if (aeHostApi && aeHostApi.core && typeof aeHostApi.core.executeAsModal === "function") {
            return aeHostApi.core.executeAsModal(fn, { commandName: title });
        }
        return Promise.resolve().then(fn);
    }

    // ---- Sandboxed Session Token Storage ----
    function getStoredToken() {
        try {
            if (typeof localStorage !== "undefined") {
                var tok = localStorage.getItem(STORAGE_TOKEN_KEY);
                if (tok && tok.trim().length > 0) return tok.trim();
            }
        } catch (e) {}
        return null;
    }

    function saveStoredToken(token) {
        try {
            if (typeof localStorage !== "undefined") {
                if (token) {
                    localStorage.setItem(STORAGE_TOKEN_KEY, token);
                } else {
                    localStorage.removeItem(STORAGE_TOKEN_KEY);
                }
            }
        } catch (e) {}
        updateTokenUi();
    }

    function updateTokenUi() {
        var tok = getStoredToken();
        if (metaTokenEl) metaTokenEl.textContent = tok ? "Paired (ok)" : "Unpaired";
        if (pairPanelEl) pairPanelEl.classList.toggle("visible", !tok);
    }

    // ---- Safe DOM Helpers ----
    function clearNode(node) {
        while (node && node.firstChild) {
            node.removeChild(node.firstChild);
        }
    }

    function renderLogs() {
        if (!logEl) return;
        var filter = logFilterEl ? String(logFilterEl.value || "").toLowerCase() : "";
        clearNode(logEl);
        for (var i = 0; i < commandLogs.length; i++) {
            var entry = commandLogs[i];
            if (filter && entry.toLowerCase().indexOf(filter) === -1) continue;
            var li = document.createElement("li");
            li.textContent = entry;
            logEl.appendChild(li);
        }
    }

    function addLog(text) {
        var time = new Date().toLocaleTimeString();
        commandLogs.unshift("[" + time + "] " + text);
        if (commandLogs.length > MAX_LOGS) commandLogs.pop();
        renderLogs();
    }

    function updateStatus(statusText, color) {
        if (statusEl) {
            statusEl.textContent = statusText;
            statusEl.style.color = color || "#ffffff";
        }
        if (statusDotEl) {
            statusDotEl.style.backgroundColor = color || "#e34850";
        }
    }

    // ---- Approval Banner & Preview Budget Chip ----
    function sendApprovalDecision(approvalId, decision) {
        if (ws && ws.readyState === WebSocket.OPEN && Protocol) {
            try {
                ws.send(JSON.stringify(Protocol.buildApprovalDecision(approvalId, decision)));
                addLog((decision === "approved" ? "Approved: " : "Denied: ") + approvalId);
                return;
            } catch (e) {}
        }
        var tok = getStoredToken();
        if (!tok || typeof fetch !== "function") return;
        fetch("http://127.0.0.1:" + httpPort + "/approvals/decide", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + tok
            },
            body: JSON.stringify({ approvalId: approvalId, decision: decision })
        }).catch(function () {});
    }

    function renderPendingApprovals() {
        if (!approvalBannerEl || !approvalsListEl) return;
        var active = [];
        for (var i = 0; i < pendingApprovals.length; i++) {
            if (pendingApprovals[i] && pendingApprovals[i].status === "pending") {
                active.push(pendingApprovals[i]);
            }
        }
        clearNode(approvalsListEl);
        if (active.length === 0) {
            approvalBannerEl.classList.remove("visible");
            return;
        }
        approvalBannerEl.classList.add("visible");
        for (var j = 0; j < active.length; j++) {
            (function (req) {
                var card = document.createElement("div");
                card.className = "approval-item";

                var title = document.createElement("div");
                title.className = "job-name";
                title.textContent = req.summary || req.tool;
                card.appendChild(title);

                var meta = document.createElement("div");
                meta.className = "job-meta";
                meta.textContent = (req.compName ? "Comp: " + req.compName + " | " : "") + "Tool: " + req.tool;
                card.appendChild(meta);

                var actions = document.createElement("div");
                actions.className = "approval-actions";

                var approveBtn = document.createElement("button");
                approveBtn.className = "btn approve";
                approveBtn.textContent =
                    req.approvalKind === "preview_budget"
                        ? "Approve Preview Budget"
                        : req.approvalKind === "analysis"
                            ? "Approve Analysis"
                            : "Approve Render";
                approveBtn.addEventListener("click", function () {
                    sendApprovalDecision(req.approvalId, "approved");
                });
                actions.appendChild(approveBtn);

                var denyBtn = document.createElement("button");
                denyBtn.className = "btn danger";
                denyBtn.textContent = "Deny";
                denyBtn.addEventListener("click", function () {
                    sendApprovalDecision(req.approvalId, "denied");
                });
                actions.appendChild(denyBtn);

                card.appendChild(actions);
                approvalsListEl.appendChild(card);
            })(active[j]);
        }
    }

    function renderActiveBudgets() {
        if (!budgetBarEl || !budgetChipEl) return;
        var now = Date.now();
        var active = [];
        for (var i = 0; i < activeBudgets.length; i++) {
            var b = activeBudgets[i];
            if (b && b.remainingFrames > 0 && (!b.expiresAt || b.expiresAt > now)) {
                active.push(b);
            }
        }
        if (active.length === 0) {
            budgetBarEl.classList.remove("visible");
            return;
        }
        budgetBarEl.classList.add("visible");
        var top = active[0];
        if (budgetLabelEl) {
            budgetLabelEl.textContent = "Preview Budget: " + (top.purpose || "QA");
        }
        budgetChipEl.textContent = top.remainingFrames + "/" + top.maxFrames + " frames left";
    }

    // ---- Native UXP Command Dispatcher (L0-L2 + JSX Bridge fallback) ----
    function executeUxpMethod(method, params) {
        if (method === "ping" || method === "ae_ping") {
            return Promise.resolve({
                pong: true,
                engine: "UXP",
                aeVersion: aeHostApi && aeHostApi.app ? String(aeHostApi.app.version || "27.1.0") : "UXP-Preview",
                projectName: aeHostApi && aeHostApi.app && aeHostApi.app.project && aeHostApi.app.project.file
                    ? String(aeHostApi.app.project.file.name)
                    : "Untitled.aep",
                parityLevel: runtimeProbe.parityLevel
            });
        }
        if (method === "getProjectInfo" || method === "ae_get_project_info") {
            var comps = [];
            if (aeHostApi && aeHostApi.app && aeHostApi.app.project && aeHostApi.app.project.items) {
                var items = aeHostApi.app.project.items;
                for (var i = 1; i <= items.length; i++) {
                    var item = items[i];
                    if (item && item.typeName === "Composition") {
                        comps.push({ id: item.id, name: item.name, width: item.width, height: item.height });
                    }
                }
            }
            return Promise.resolve({
                engine: "UXP",
                aeVersion: aeHostApi && aeHostApi.app ? String(aeHostApi.app.version || "27.1.0") : "UXP-Preview",
                compCount: comps.length,
                compositions: comps
            });
        }
        if (runtimeProbe.hasExtendScriptBridge && aeHostApi) {
            var evalFn = typeof aeHostApi.evalExtendScript === "function"
                ? aeHostApi.evalExtendScript.bind(aeHostApi)
                : aeHostApi.app.evalExtendScript.bind(aeHostApi.app);
            var callStr = "aeBridge.dispatch(" + JSON.stringify(method) + "," + JSON.stringify(encodeURIComponent(JSON.stringify(params || {}))) + ")";
            return runInModal("AE Bridge: " + method, function () {
                return Promise.resolve(evalFn(callStr)).then(function (raw) {
                    var parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                    if (!parsed || !parsed.ok) {
                        throw new Error((parsed && parsed.error) || "UXP ExtendScript dispatch failed");
                    }
                    return parsed.result;
                });
            });
        }
        return Promise.reject(new Error("UNSUPPORTED_ON_HOST: Method '" + method + "' is not yet implemented natively in UXP (" + runtimeProbe.parityLevel + ")."));
    }

    // ---- Jobs Tab ----
    function refreshJobs() {
        var tok = getStoredToken();
        if (!tok || typeof fetch !== "function" || !jobsListEl) return;
        fetch("http://127.0.0.1:" + httpPort + "/jobs", {
            headers: { "Authorization": "Bearer " + tok }
        })
            .then(function (res) { return res.json(); })
            .then(function (data) {
                if (Array.isArray(data.pendingApprovals)) {
                    pendingApprovals = data.pendingApprovals;
                    renderPendingApprovals();
                }
                if (Array.isArray(data.activeBudgets)) {
                    activeBudgets = data.activeBudgets;
                    renderActiveBudgets();
                }
                var allJobs = []
                    .concat(data.renderJobs || [])
                    .concat(data.blenderJobs || [])
                    .concat(data.mediaJobs || []);
                clearNode(jobsListEl);
                if (allJobs.length === 0) {
                    var empty = document.createElement("div");
                    empty.className = "list-empty";
                    empty.textContent = "No active background jobs.";
                    jobsListEl.appendChild(empty);
                    return;
                }
                for (var i = 0; i < allJobs.length; i++) {
                    var job = allJobs[i];
                    var item = document.createElement("div");
                    item.className = "job-item";
                    var head = document.createElement("div");
                    head.className = "job-name";
                    head.textContent = job.compName || job.label || job.jobId;
                    item.appendChild(head);
                    var meta = document.createElement("div");
                    meta.className = "job-meta";
                    meta.textContent = "Status: " + (job.status || "running");
                    item.appendChild(meta);
                    jobsListEl.appendChild(item);
                }
            })
            .catch(function () {});
    }

    // ---- WebSocket Protocol v2 Connection & 6-Digit Pairing ----
    function scheduleReconnect() {
        if (!Protocol) return;
        var calc = Protocol.computeReconnectDelay(reconnectDelay, 5000);
        reconnectDelay = calc.nextBaseMs;
        addLog("Reconnecting in " + calc.delayMs + "ms...");
        setTimeout(function () { connect(null); }, calc.delayMs);
    }

    function connect(pairingCode) {
        if (!Protocol) {
            updateStatus("Protocol client missing", "#e34850");
            return;
        }
        var token = getStoredToken();
        if (!token && !pairingCode) {
            updateStatus("Pairing required", "#e68619");
            updateTokenUi();
            return;
        }

        if (ws) {
            try { ws.close(); } catch (e) {}
            ws = null;
        }

        isAuthenticated = false;
        updateStatus(pairingCode ? "Pairing..." : "Connecting...", "#e68619");

        try {
            ws = new WebSocket(wsUrl);
        } catch (err) {
            updateStatus("Disconnected", "#e34850");
            scheduleReconnect();
            return;
        }

        ws.onopen = function () {
            var caps = ["ping", "progress", "cancel", "controlRoom", "renderApproval", "busyHeartbeat", "uxpV8"];
            if (runtimeProbe.hasExecuteAsModal) caps.push("executeAsModal");
            if (pairingCode) {
                ws.send(JSON.stringify(Protocol.buildPairRequestMessage({
                    code: pairingCode,
                    engine: "UXP",
                    panelVersion: PANEL_VERSION,
                    hostLabel: "AE UXP Control Room",
                    capabilities: caps,
                    supportedMethods: runtimeProbe.supportedMethods
                })));
                addLog("Sent 6-digit pairing request...");
            } else {
                ws.send(JSON.stringify(Protocol.buildAuthMessage({
                    token: token,
                    engine: "UXP",
                    panelVersion: PANEL_VERSION,
                    capabilities: caps,
                    supportedMethods: runtimeProbe.supportedMethods
                })));
                addLog("Sent Protocol v2 UXP auth handshake...");
            }
        };

        ws.onclose = function (evt) {
            isAuthenticated = false;
            updateStatus("Disconnected (" + evt.code + ")", "#e34850");
            if (getStoredToken()) {
                scheduleReconnect();
            }
        };

        ws.onerror = function () {
            updateStatus("Connection error", "#e34850");
        };

        ws.onmessage = function (event) {
            try {
                var data = JSON.parse(event.data);
                Protocol.handleIncomingFrame(data, {
                    onPairOk: function (msg) {
                        if (msg.sessionToken) saveStoredToken(msg.sessionToken);
                        isAuthenticated = true;
                        reconnectDelay = 500;
                        if (pairCodeInputEl) pairCodeInputEl.value = "";
                        updateStatus("Connected (UXP v2)", "#2d9d78");
                        addLog("Paired & authenticated with server v" + (msg.serverVersion || PANEL_VERSION));
                    },
                    onPairFailed: function (msg) {
                        updateStatus("Pairing failed", "#e34850");
                        if (pairHintEl) pairHintEl.textContent = msg.error || "Invalid code";
                        addLog("Pairing failed: " + (msg.error || msg.errorCode));
                    },
                    onAuthOk: function (msg) {
                        isAuthenticated = true;
                        reconnectDelay = 500;
                        updateStatus("Connected (UXP v2)", "#2d9d78");
                        addLog("Authenticated UXP host (server v" + (msg.serverVersion || PANEL_VERSION) + ")");
                    },
                    onAuthFailed: function (msg) {
                        isAuthenticated = false;
                        updateStatus("Auth failed", "#e34850");
                        addLog("Auth failed: " + (msg.error || "Invalid token"));
                    },
                    onHeartbeatPing: function (msg) {
                        if (ws && ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify(Protocol.buildHeartbeatPong({
                                timestamp: msg.timestamp,
                                aeBusy: Boolean(activeBusyMethod),
                                activeMethod: activeBusyMethod,
                                busyForMs: activeBusyMethod ? (Date.now() - activeBusyStartedAt) : 0
                            })));
                        }
                    },
                    onApprovalUpdate: function (msg) {
                        if (Array.isArray(msg.pendingApprovals)) {
                            pendingApprovals = msg.pendingApprovals;
                            renderPendingApprovals();
                        }
                        if (Array.isArray(msg.activeBudgets)) {
                            activeBudgets = msg.activeBudgets;
                            renderActiveBudgets();
                        }
                    },
                    onBudgetUpdate: function (msg) {
                        if (Array.isArray(msg.activeBudgets)) {
                            activeBudgets = msg.activeBudgets;
                            renderActiveBudgets();
                        }
                    },
                    onCommand: function (msg) {
                        var method = String(msg.method || "");
                        if (!Protocol.isValidMethodName(method)) {
                            ws.send(JSON.stringify(Protocol.buildCallResponse({
                                id: msg.id,
                                ok: false,
                                error: "Invalid method name"
                            })));
                            return;
                        }
                        addLog("UXP Command: " + method);
                        activeBusyMethod = method;
                        activeBusyStartedAt = Date.now();
                        executeUxpMethod(method, msg.params || {})
                            .then(function (result) {
                                activeBusyMethod = null;
                                activeBusyStartedAt = 0;
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify(Protocol.buildCallResponse({
                                        id: msg.id,
                                        ok: true,
                                        result: result
                                    })));
                                }
                            })
                            .catch(function (err) {
                                activeBusyMethod = null;
                                activeBusyStartedAt = 0;
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify(Protocol.buildCallResponse({
                                        id: msg.id,
                                        ok: false,
                                        error: err && err.message ? err.message : String(err)
                                    })));
                                }
                            });
                    }
                });
            } catch (e) {
                addLog("Frame parse error: " + e.message);
            }
        };
    }

    // ---- Tab & Control Event Wiring ----
    var tabButtons = document.querySelectorAll(".tab-btn");
    for (var t = 0; t < tabButtons.length; t++) {
        (function (btn) {
            btn.addEventListener("click", function () {
                var target = btn.getAttribute("data-tab");
                activeTab = target;
                for (var j = 0; j < tabButtons.length; j++) {
                    tabButtons[j].classList.toggle("active", tabButtons[j] === btn);
                }
                var panels = document.querySelectorAll(".tab-panel");
                for (var k = 0; k < panels.length; k++) {
                    panels[k].classList.toggle("active", panels[k].id === "tab-" + target);
                }
                if (target === "jobs") refreshJobs();
            });
        })(tabButtons[t]);
    }

    var btnPairSubmit = document.getElementById("btn-pair-submit");
    if (btnPairSubmit) {
        btnPairSubmit.addEventListener("click", function () {
            var code = pairCodeInputEl ? String(pairCodeInputEl.value || "").trim() : "";
            if (!/^\d{6}$/.test(code)) {
                if (pairHintEl) pairHintEl.textContent = "Please enter the exact 6-digit code.";
                return;
            }
            connect(code);
        });
    }

    var btnResetPair = document.getElementById("btn-reset-pair");
    if (btnResetPair) {
        btnResetPair.addEventListener("click", function () {
            saveStoredToken(null);
            if (ws) {
                try { ws.close(); } catch (e) {}
            }
            updateStatus("Pairing required", "#e68619");
            addLog("Cleared paired UXP session token.");
        });
    }

    var btnReconnect = document.getElementById("btn-reconnect");
    if (btnReconnect) {
        btnReconnect.addEventListener("click", function () { connect(null); });
    }

    var btnProbe = document.getElementById("btn-probe-uxp");
    if (btnProbe) {
        btnProbe.addEventListener("click", function () {
            var p = probeAfterEffectsUxpRuntime();
            addLog("Probe: parity=" + p.parityLevel + ", aeApi=" + p.hasAfterEffectsModule + ", modal=" + p.hasExecuteAsModal + ", jsx=" + p.hasExtendScriptBridge);
        });
    }

    var btnClearLog = document.getElementById("btn-clear-log");
    if (btnClearLog) {
        btnClearLog.addEventListener("click", function () {
            commandLogs = [];
            renderLogs();
        });
    }
    if (logFilterEl) logFilterEl.addEventListener("input", renderLogs);

    var btnRefreshJobs = document.getElementById("btn-refresh-jobs");
    if (btnRefreshJobs) btnRefreshJobs.addEventListener("click", refreshJobs);

    // Boot
    probeAfterEffectsUxpRuntime();
    updateTokenUi();
    if (getStoredToken()) {
        connect(null);
    } else {
        addLog("UXP Control Room ready. Enter a 6-digit code from ae_pair_host to pair.");
    }
})();
