(function () {
    var PANEL_VERSION = "3.0.0";
    var Protocol = typeof AeBridgeProtocol !== "undefined" ? AeBridgeProtocol : null;
    var MAX_LOGS = 30;
    var csInterface = new CSInterface();

    var statusEl = document.getElementById("status");
    var statusDotEl = document.getElementById("status-dot");
    var logEl = document.getElementById("log");
    var logFilterEl = document.getElementById("log-filter");
    var jobsListEl = document.getElementById("jobs-list");
    var cpListEl = document.getElementById("checkpoints-list");
    var cpLabelEl = document.getElementById("cp-label");
    var metaWsUrlEl = document.getElementById("meta-ws-url");
    var metaTokenEl = document.getElementById("meta-token-state");
    var approvalBannerEl = document.getElementById("approval-banner");
    var approvalsListEl = document.getElementById("approvals-list");
    var budgetBarEl = document.getElementById("budget-bar");
    var budgetLabelEl = document.getElementById("budget-label");
    var budgetChipEl = document.getElementById("budget-chip");
    var pairingBannerEl = document.getElementById("pairing-banner");
    var pairingLabelEl = document.getElementById("pairing-label");
    var pairingCodeEl = document.getElementById("pairing-code");
    var pairingClearTimer = null;

    var ws = null;
    var commandLogs = [];
    var pendingApprovals = [];
    var activeBudgets = [];
    var isAuthenticated = false;
    var activeEvalCount = 0;
    var activeEvalMethod = null;
    var activeEvalStartedAt = 0;
    var reconnectDelay = 500;
    var heartbeatInterval = null;
    var jobsPollTimer = null;
    var activeTab = "live";

    function getEnvVar(name, fallback) {
        try {
            if (typeof process !== "undefined" && process.env && process.env[name]) {
                return String(process.env[name]);
            }
        } catch (e) {}
        return fallback;
    }

    var wsPort = parseInt(getEnvVar("AE_BRIDGE_PORT", "8765"), 10) || 8765;
    var httpPort = parseInt(getEnvVar("AE_BRIDGE_HTTP_PORT", "8767"), 10) || 8767;
    var wsUrl = "ws://127.0.0.1:" + wsPort;

    if (metaWsUrlEl) {
        metaWsUrlEl.textContent = wsUrl;
    }

    function renderLogs() {
        if (!logEl) return;
        var filter = logFilterEl ? String(logFilterEl.value || "").toLowerCase() : "";
        while (logEl.firstChild) {
            logEl.removeChild(logEl.firstChild);
        }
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
        if (commandLogs.length > MAX_LOGS) {
            commandLogs.pop();
        }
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

    function getAuthToken() {
        try {
            if (typeof require === "function") {
                var fs = require("fs");
                var os = require("os");
                var path = require("path");
                var homeDir = getEnvVar("AE_BRIDGE_HOME", path.join(os.homedir(), ".ae-bridge"));
                var tokenPath = path.join(homeDir, "token");
                if (fs.existsSync(tokenPath)) {
                    var tok = fs.readFileSync(tokenPath, "utf-8").trim();
                    if (metaTokenEl) metaTokenEl.textContent = tok ? "Present (ok)" : "Empty";
                    return tok;
                }
                if (metaTokenEl) metaTokenEl.textContent = "Missing";
            }
        } catch (e) {
            console.error("[ae-bridge] Error reading auth token:", e);
            if (metaTokenEl) metaTokenEl.textContent = "Read error";
        }
        return null;
    }

    // Load ExtendScript dispatcher
    var extPath = csInterface.getSystemPath(SystemPath.EXTENSION);
    var cleanPath = extPath.replace(/\\/g, "/") + "/jsx/dispatcher.jsx";

    function loadDispatcherJsx(callback) {
        csInterface.evalScript("$.evalFile(File(" + JSON.stringify(cleanPath) + "))", function (res) {
            if (callback) callback(res);
        });
    }

    loadDispatcherJsx(function () {
        addLog("Loaded dispatcher: " + cleanPath);
    });

    function runLocalAeCommand(method, params, onDone) {
        if (!/^[A-Za-z0-9_]+$/.test(method)) {
            addLog("✗ Rejected invalid local method name");
            if (onDone) onDone({ ok: false, error: "Invalid method name" });
            return;
        }
        var callStr =
            "aeBridge.dispatch(" +
            JSON.stringify(method) +
            "," +
            JSON.stringify(encodeURIComponent(JSON.stringify(params || {}))) +
            ")";
        csInterface.evalScript(callStr, function (rawResult) {
            if (rawResult === "EvalScript error." || !rawResult) {
                addLog("✗ EvalScript error on: " + method);
                if (onDone) onDone({ ok: false, error: "EvalScript error." });
                return;
            }
            try {
                var parsed = JSON.parse(rawResult);
                addLog((parsed.ok ? "✓ " : "✗ ") + "[Panel] " + method);
                if (onDone) onDone(parsed);
            } catch (err) {
                addLog("✗ JSON parse error on: " + method);
                if (onDone) onDone({ ok: false, error: err.message });
            }
        });
    }

    function triggerFullHotReload(onDone) {
        loadDispatcherJsx(function () {
            addLog("↻ Reloaded dispatcher.jsx");
            runLocalAeCommand("ae_reload_tools", {}, onDone);
        });
    }

    // ---- Tab Switching ----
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
                if (target === "jobs") {
                    refreshJobs();
                } else if (target === "checkpoints") {
                    refreshCheckpoints();
                } else if (target === "controls") {
                    getAuthToken();
                }
            });
        })(tabButtons[t]);
    }

    // ---- Live Tab Controls ----
    if (logFilterEl) {
        logFilterEl.addEventListener("input", renderLogs);
    }
    var btnClearLog = document.getElementById("btn-clear-log");
    if (btnClearLog) {
        btnClearLog.addEventListener("click", function () {
            commandLogs = [];
            renderLogs();
        });
    }
    var btnReloadJsx = document.getElementById("btn-reload-jsx");
    if (btnReloadJsx) {
        btnReloadJsx.addEventListener("click", function () {
            triggerFullHotReload();
        });
    }
    var btnReloadJsxCtrl = document.getElementById("btn-reload-jsx-ctrl");
    if (btnReloadJsxCtrl) {
        btnReloadJsxCtrl.addEventListener("click", function () {
            triggerFullHotReload();
        });
    }

    // ---- Jobs Tab (Hub HTTP Bridge) ----
    function clearNode(node) {
        while (node && node.firstChild) {
            node.removeChild(node.firstChild);
        }
    }

    function renderEmpty(container, message) {
        clearNode(container);
        var div = document.createElement("div");
        div.className = "list-empty";
        div.textContent = message;
        container.appendChild(div);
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

                var details = [];
                if (req.compName) details.push("Comp: " + req.compName);
                if (req.preset) details.push("Preset: " + req.preset);
                if (req.frames) details.push("Frames: " + req.frames);
                if (req.outputPath) details.push("Out: " + req.outputPath);
                var meta = document.createElement("div");
                meta.className = "job-meta";
                meta.textContent = details.join(" · ") || ("ID: " + req.approvalId);
                card.appendChild(meta);

                var actions = document.createElement("div");
                actions.className = "approval-actions";

                var approveBtn = document.createElement("button");
                approveBtn.className = "btn approve";
                approveBtn.style.flex = "1";
                approveBtn.textContent =
                    req.approvalKind === "preview_budget"
                        ? "Approve Budget"
                        : req.tier === "analysis"
                            ? "Approve Analysis"
                            : "Approve Render";
                approveBtn.addEventListener("click", function () {
                    sendRenderApprovalDecision(req.approvalId, "approved");
                });

                var denyBtn = document.createElement("button");
                denyBtn.className = "btn danger";
                denyBtn.style.flex = "1";
                denyBtn.textContent = "Deny";
                denyBtn.addEventListener("click", function () {
                    sendRenderApprovalDecision(req.approvalId, "denied");
                });

                actions.appendChild(approveBtn);
                actions.appendChild(denyBtn);
                card.appendChild(actions);
                approvalsListEl.appendChild(card);
            })(active[j]);
        }
    }

    function renderActiveBudgets() {
        if (!budgetBarEl || !budgetLabelEl || !budgetChipEl) return;
        var valid = [];
        for (var i = 0; i < activeBudgets.length; i++) {
            var b = activeBudgets[i];
            if (b && typeof b.remainingFrames === "number" && b.remainingFrames > 0) {
                valid.push(b);
            }
        }
        if (valid.length === 0) {
            budgetBarEl.classList.remove("visible");
            return;
        }
        var top = valid[0];
        budgetBarEl.classList.add("visible");
        budgetLabelEl.textContent = "Preview Budget (" + (top.compName || "active comp") + ")";
        budgetChipEl.textContent = top.remainingFrames + "/" + top.maxFrames + " frames";
    }

    function sendRenderApprovalDecision(approvalId, decision) {
        if (ws && ws.readyState === WebSocket.OPEN && isAuthenticated) {
            try {
                ws.send(JSON.stringify({
                    type: "render_approval_decision",
                    approvalId: approvalId,
                    decision: decision
                }));
                addLog((decision === "approved" ? "✓ Approved " : "✗ Denied ") + "render " + approvalId);
                return;
            } catch (eWs) {}
        }
        var token = getAuthToken();
        if (token && typeof fetch === "function") {
            fetch("http://127.0.0.1:" + httpPort + "/approvals/decide", {
                method: "POST",
                headers: {
                    Authorization: "Bearer " + token,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ approvalId: approvalId, decision: decision })
            })
                .then(function () {
                    addLog((decision === "approved" ? "✓ Approved " : "✗ Denied ") + "render " + approvalId);
                    refreshJobs();
                })
                .catch(function (err) {
                    addLog("Approval send failed: " + err.message);
                });
        }
    }

    function cancelBackgroundJob(kind, jobId) {
        var token = getAuthToken();
        if (!token || typeof fetch !== "function") return;
        fetch("http://127.0.0.1:" + httpPort + "/jobs/cancel", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kind: kind, jobId: jobId })
        })
            .then(function () {
                addLog("Cancelled " + kind + " job " + jobId);
                refreshJobs();
            })
            .catch(function (err) {
                addLog("Cancel failed: " + err.message);
            });
    }

    function refreshJobs() {
        if (!jobsListEl) return;
        var token = getAuthToken();
        if (!token || typeof fetch !== "function") {
            renderEmpty(jobsListEl, "Jobs monitor requires auth token & Hub HTTP bridge.");
            return;
        }
        fetch("http://127.0.0.1:" + httpPort + "/jobs", {
            headers: { Authorization: "Bearer " + token }
        })
            .then(function (res) {
                if (!res.ok) throw new Error("HTTP " + res.status);
                return res.json();
            })
            .then(function (data) {
                var items = [];
                var rJobs = Array.isArray(data.renderJobs) ? data.renderJobs : [];
                var bJobs = Array.isArray(data.blenderJobs) ? data.blenderJobs : [];
                var mJobs = Array.isArray(data.mediaJobs) ? data.mediaJobs : [];
                for (var i = 0; i < rJobs.length; i++) {
                    items.push({ kind: "render", job: rJobs[i] });
                }
                for (var j = 0; j < bJobs.length; j++) {
                    items.push({ kind: "blender", job: bJobs[j] });
                }
                for (var k2 = 0; k2 < mJobs.length; k2++) {
                    items.push({ kind: "media", job: mJobs[k2] });
                }

                if (items.length === 0) {
                    renderEmpty(jobsListEl, "No active or recent background jobs.");
                    return;
                }

                clearNode(jobsListEl);
                for (var m = 0; m < items.length; m++) {
                    (function (entry) {
                        var job = entry.job;
                        var pct = (job.progress && typeof job.progress.percent === "number")
                            ? Math.max(0, Math.min(100, Math.round(job.progress.percent)))
                            : (job.status === "completed" ? 100 : 0);

                        var wrap = document.createElement("div");
                        wrap.className = "job-item";

                        var head = document.createElement("div");
                        head.className = "job-head";

                        var title = document.createElement("span");
                        title.className = "job-name";
                        title.textContent =
                            (entry.kind === "render" ? "[AE] " : entry.kind === "media" ? "[Media] " : "[Blender] ") +
                            (job.compName || job.target || job.action || job.id);
                        head.appendChild(title);

                        if (job.status === "running" || job.status === "queued") {
                            var cancelBtn = document.createElement("button");
                            cancelBtn.className = "btn danger";
                            cancelBtn.textContent = "Cancel";
                            cancelBtn.addEventListener("click", function () {
                                cancelBackgroundJob(entry.kind, job.id);
                            });
                            head.appendChild(cancelBtn);
                        }

                        var meta = document.createElement("div");
                        meta.className = "job-meta";
                        meta.textContent = "Status: " + job.status + " • " + pct + "% • ID: " + job.id;

                        var track = document.createElement("div");
                        track.className = "progress-track";
                        var bar = document.createElement("div");
                        bar.className = "progress-bar";
                        bar.style.width = pct + "%";
                        track.appendChild(bar);

                        wrap.appendChild(head);
                        wrap.appendChild(meta);
                        wrap.appendChild(track);
                        jobsListEl.appendChild(wrap);
                    })(items[m]);
                }
            })
            .catch(function () {
                renderEmpty(
                    jobsListEl,
                    "Hub HTTP bridge idle (set AE_BRIDGE_HTTP_PORT=" + httpPort + " to stream background jobs)."
                );
            });
    }

    var btnRefreshJobs = document.getElementById("btn-refresh-jobs");
    if (btnRefreshJobs) {
        btnRefreshJobs.addEventListener("click", refreshJobs);
    }

    // ---- Checkpoints Tab ----
    function refreshCheckpoints() {
        if (!cpListEl) return;
        runLocalAeCommand("ae_list_checkpoints", {}, function (res) {
            if (!res || !res.ok || !res.result) {
                renderEmpty(cpListEl, (res && res.error) ? res.error : "Save the project first to list checkpoints.");
                return;
            }
            var list = Array.isArray(res.result.checkpoints) ? res.result.checkpoints : [];
            if (list.length === 0) {
                renderEmpty(cpListEl, "No checkpoints saved yet.");
                return;
            }
            clearNode(cpListEl);
            for (var i = 0; i < list.length; i++) {
                (function (cp) {
                    var wrap = document.createElement("div");
                    wrap.className = "cp-item";

                    var head = document.createElement("div");
                    head.className = "cp-head";

                    var name = document.createElement("span");
                    name.className = "cp-name";
                    name.textContent = cp.label || cp.fileName || cp.name || ("Checkpoint " + (i + 1));
                    head.appendChild(name);

                    var restoreBtn = document.createElement("button");
                    restoreBtn.className = "btn";
                    restoreBtn.textContent = "Restore";
                    restoreBtn.addEventListener("click", function () {
                        var restoreParams = { confirm: true };
                        if (cp.path) restoreParams.checkpointPath = cp.path;
                        else if (cp.label) restoreParams.label = cp.label;
                        runLocalAeCommand("ae_restore_checkpoint", restoreParams, function () {
                            refreshCheckpoints();
                        });
                    });
                    head.appendChild(restoreBtn);

                    var meta = document.createElement("div");
                    meta.className = "cp-meta";
                    meta.textContent = cp.timestamp || cp.modified || cp.path || "";

                    wrap.appendChild(head);
                    wrap.appendChild(meta);
                    cpListEl.appendChild(wrap);
                })(list[i]);
            }
        });
    }

    var btnCreateCp = document.getElementById("btn-create-cp");
    if (btnCreateCp) {
        btnCreateCp.addEventListener("click", function () {
            var label = cpLabelEl ? String(cpLabelEl.value || "").trim() : "";
            runLocalAeCommand("ae_checkpoint", label ? { label: label } : {}, function () {
                if (cpLabelEl) cpLabelEl.value = "";
                refreshCheckpoints();
            });
        });
    }
    var btnRefreshCp = document.getElementById("btn-refresh-cp");
    if (btnRefreshCp) {
        btnRefreshCp.addEventListener("click", refreshCheckpoints);
    }

    // ---- Controls Tab ----
    var btnDraft = document.getElementById("btn-mode-draft");
    if (btnDraft) {
        btnDraft.addEventListener("click", function () {
            runLocalAeCommand("ae_set_quality_mode", { mode: "draft" });
        });
    }
    var btnFinal = document.getElementById("btn-mode-final");
    if (btnFinal) {
        btnFinal.addEventListener("click", function () {
            runLocalAeCommand("ae_set_quality_mode", { mode: "final" });
        });
    }
    var btnSaveProject = document.getElementById("btn-save-project");
    if (btnSaveProject) {
        btnSaveProject.addEventListener("click", function () {
            runLocalAeCommand("ae_save_project", {});
        });
    }

    // Periodic poll for Jobs tab when visible
    jobsPollTimer = setInterval(function () {
        if (activeTab === "jobs") {
            refreshJobs();
        }
    }, 3000);

    // ---- WebSocket Bridge Connection ----
    function scheduleReconnect() {
        if (heartbeatInterval) {
            clearInterval(heartbeatInterval);
            heartbeatInterval = null;
        }

        // Exponential backoff with +/- 20% random jitter
        var jitter = 0.8 + Math.random() * 0.4;
        var actualDelay = Math.round(reconnectDelay * jitter);
        addLog("Reconnecting in " + actualDelay + "ms...");
        setTimeout(connect, actualDelay);
        reconnectDelay = Math.min(5000, reconnectDelay * 2);
    }

    function connect() {
        isAuthenticated = false;
        updateStatus("Connecting...", "#e68619");

        try {
            ws = new WebSocket(wsUrl);
        } catch (e) {
            updateStatus("Disconnected — retrying", "#e34850");
            scheduleReconnect();
            return;
        }

        ws.onopen = function () {
            var token = getAuthToken();
            if (!token) {
                updateStatus("Auth failed: token missing", "#e34850");
                addLog("Auth token missing at ~/.ae-bridge/token");
                try { ws.close(); } catch (e) {}
                scheduleReconnect();
                return;
            }

            updateStatus("Authenticating...", "#e68619");
            addLog("Sending protocol v2 handshake...");
            try {
                var authMsg = Protocol
                    ? Protocol.buildAuthMessage({
                        token: token,
                        panelVersion: PANEL_VERSION,
                        engine: "CEP",
                        capabilities: ["executeScript", "ping", "batch", "progress", "cancel", "controlRoom", "renderApproval", "busyHeartbeat"],
                        supportedMethods: ["*"]
                    })
                    : {
                        type: "auth",
                        token: token,
                        protocolVersion: 2,
                        panelVersion: PANEL_VERSION,
                        engine: "CEP",
                        capabilities: ["executeScript", "ping", "batch", "progress", "cancel", "controlRoom", "renderApproval", "busyHeartbeat"],
                        supportedMethods: ["*"]
                    };
                ws.send(JSON.stringify(authMsg));
            } catch (eSend) {
                updateStatus("Auth failed: send error", "#e34850");
            }
        };

        ws.onclose = function (evt) {
            if (!isAuthenticated) {
                updateStatus("Disconnected / Auth failed", "#e34850");
            } else {
                updateStatus("Disconnected — retrying", "#e34850");
            }
            isAuthenticated = false;
            addLog("WebSocket closed (" + evt.code + ").");
            scheduleReconnect();
        };

        ws.onerror = function () {
            updateStatus("Connection error", "#e34850");
        };

        ws.onmessage = function (event) {
            try {
                var data = JSON.parse(event.data);

                if (data.type === "auth_ok") {
                    isAuthenticated = true;
                    reconnectDelay = 500;
                    updateStatus("Connected (v" + (data.protocolVersion || 2) + ")", "#2d9d78");
                    addLog("✓ Authenticated with server (v" + (data.serverVersion || PANEL_VERSION) + ")");
                    return;
                }

                if (data.type === "auth_failed") {
                    isAuthenticated = false;
                    updateStatus("Auth failed", "#e34850");
                    addLog("✗ Authentication failed: " + (data.error || "Invalid token"));
                    try { ws.close(); } catch (e) {}
                    return;
                }

                if (data.type === "heartbeat_ping") {
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        try {
                            ws.send(JSON.stringify({
                                type: "heartbeat_pong",
                                timestamp: data.timestamp,
                                aeBusy: activeEvalCount > 0,
                                activeMethod: activeEvalMethod,
                                busyForMs: activeEvalCount > 0 && activeEvalStartedAt > 0 ? (Date.now() - activeEvalStartedAt) : 0
                            }));
                        } catch (ePong) {}
                    }
                    return;
                }

                if (data.type === "render_approval_event" || data.type === "render_approval_sync" || data.type === "render_approval_ack") {
                    if (Array.isArray(data.pendingApprovals)) {
                        pendingApprovals = data.pendingApprovals;
                        renderPendingApprovals();
                    }
                    if (Array.isArray(data.activeBudgets)) {
                        activeBudgets = data.activeBudgets;
                        renderActiveBudgets();
                    }
                    if (data.type === "render_approval_event" && data.event === "requested" && data.approval) {
                        addLog("⚠ Approval requested: " + (data.approval.summary || data.approval.tool));
                    }
                    return;
                }

                if (data.type === "preview_budget_event") {
                    if (Array.isArray(data.activeBudgets)) {
                        activeBudgets = data.activeBudgets;
                        renderActiveBudgets();
                    }
                    if (data.budget) {
                        addLog("🎞 Preview budget (" + data.event + "): " + data.budget.remainingFrames + "/" + data.budget.maxFrames + " frames");
                    }
                    return;
                }

                if (data.type === "pairing_code_event") {
                    if (pairingClearTimer) {
                        clearTimeout(pairingClearTimer);
                        pairingClearTimer = null;
                    }
                    if (data.event === "created" && data.code && pairingBannerEl && pairingCodeEl) {
                        pairingCodeEl.textContent = String(data.code);
                        if (pairingLabelEl) {
                            pairingLabelEl.textContent = (data.engine || "UXP") + " Pairing Code (" + (data.ttlSeconds || 120) + "s)";
                        }
                        pairingBannerEl.classList.add("visible");
                        addLog("🔑 Pairing code generated for " + (data.engine || "UXP") + ": " + data.code);
                        pairingClearTimer = setTimeout(function () {
                            if (pairingBannerEl) pairingBannerEl.classList.remove("visible");
                        }, (data.ttlSeconds || 120) * 1000);
                    } else if (pairingBannerEl) {
                        pairingBannerEl.classList.remove("visible");
                        if (data.event === "paired") {
                            addLog("✓ Paired host connected (" + (data.engine || "UXP") + ")");
                        }
                    }
                    return;
                }

                var id = data.id;
                var method = String(data.method || "");
                var params = data.params || {};

                if (!/^[A-Za-z0-9_]+$/.test(method)) {
                    addLog("✗ Rejected invalid method name");
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({
                            id: id,
                            ok: false,
                            error: "Invalid method name: only alphanumeric and underscore characters are allowed."
                        }));
                    }
                    return;
                }

                addLog("Command: " + method);

                function dispatchToExtendScript() {
                    var callStr = "aeBridge.dispatch(" + JSON.stringify(method) + "," + JSON.stringify(encodeURIComponent(JSON.stringify(params))) + ")";
                    activeEvalCount++;
                    activeEvalMethod = method;
                    activeEvalStartedAt = Date.now();

                    csInterface.evalScript(callStr, function (rawResult) {
                        activeEvalCount = Math.max(0, activeEvalCount - 1);
                        if (activeEvalCount === 0) {
                            activeEvalMethod = null;
                            activeEvalStartedAt = 0;
                        }
                        if (rawResult === "EvalScript error." || !rawResult) {
                            addLog("EvalScript error on: " + method);
                            if (ws && ws.readyState === WebSocket.OPEN) {
                                ws.send(JSON.stringify({
                                    id: id,
                                    ok: false,
                                    error: "EvalScript error."
                                }));
                            }
                            return;
                        }

                        try {
                            var parsed = JSON.parse(rawResult);
                            addLog((parsed.ok ? "✓ " : "✗ ") + method);
                            if (ws && ws.readyState === WebSocket.OPEN) {
                                ws.send(JSON.stringify({
                                    id: id,
                                    ok: !!parsed.ok,
                                    result: parsed.result,
                                    error: parsed.error,
                                    errorName: parsed.errorName,
                                    line: parsed.line,
                                    file: parsed.file,
                                    stack: parsed.stack
                                }));
                            }
                        } catch (e) {
                            addLog("JSON error: " + e.message);
                            if (ws && ws.readyState === WebSocket.OPEN) {
                                ws.send(JSON.stringify({
                                    id: id,
                                    ok: false,
                                    error: "Failed to parse ExtendScript response: " + e.message
                                }));
                            }
                        }
                    });
                }

                // Full hot-reload: when ae_reload_tools is invoked, reload dispatcher.jsx too
                // so changes to dispatcher.jsx and json.jsx take effect without restarting AE.
                if (method === "ae_reload_tools" || method === "reloadTools") {
                    loadDispatcherJsx(function () {
                        addLog("↻ Reloaded dispatcher.jsx");
                        dispatchToExtendScript();
                    });
                } else {
                    dispatchToExtendScript();
                }
            } catch (err) {
                addLog("Parse error: " + err.message);
            }
        };
    }

    connect();
})();
