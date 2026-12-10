// Rendering, Template Management, and Export Tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading render.jsx");
    }

    var PRESET_PATTERNS = {
        "mp4High": [/match.*source.*high/i, /h\.?264.*high/i, /h\.?264/i, /high.*quality/i, /mp4/i, /lossless/i],
        "mp4Web": [/web/i, /youtube/i, /vimeo/i, /medium/i, /h\.?264/i, /mp4/i],
        "prores422": [/prores.*422/i, /apple prores.*422/i, /apple prores/i, /prores/i],
        "proresProxy": [/prores.*proxy/i, /proxy/i],
        "prores4444Alpha": [/prores.*4444/i, /lossless.*alpha/i, /with alpha/i, /alpha/i],
        "pngSequence": [/png.*sequence/i, /png/i],
        "pngAlphaSequence": [/png.*alpha/i, /png.*sequence/i, /png/i],
        "wav": [/wav/i, /audio.*only/i, /aiff/i]
    };

    function extractMbps(name) {
        if (!name) return null;
        var match = String(name).match(/(\d+(?:\.\d+)?)\s*mbps/i);
        if (match) {
            return parseFloat(match[1]);
        }
        return null;
    }

    function findTemplateForPreset(om, presetName) {
        if (!om || !om.templates) return null;
        var templates = om.templates;
        var preset = String(presetName);

        // 1. Template lookup order: templates whose name starts with "AE Bridge" matching the preset
        if (preset === "mp4High" || preset === "mp4Web") {
            var targetExact = preset === "mp4High" ? "AE Bridge H264 High" : "AE Bridge H264 Web";
            var targetKeyword = preset === "mp4High" ? "high" : "web";

            // Check exact name first
            for (var i = 0; i < templates.length; i++) {
                var tExact = templates[i];
                if (tExact && tExact.toLowerCase() === targetExact.toLowerCase()) {
                    return {
                        name: tExact,
                        isAeBridge: true,
                        mbps: extractMbps(tExact)
                    };
                }
            }

            // Check if name starts with "AE Bridge" and contains the preset keyword
            for (var j = 0; j < templates.length; j++) {
                var tPrefix = templates[j];
                if (tPrefix && tPrefix.toLowerCase().indexOf("ae bridge") === 0 && tPrefix.toLowerCase().indexOf(targetKeyword) !== -1) {
                    return {
                        name: tPrefix,
                        isAeBridge: true,
                        mbps: extractMbps(tPrefix)
                    };
                }
            }
        }

        // 2. Fallback keyword search:
        // choosing the HIGHEST Mbps number found in the template name for mp4High and the lowest for mp4Web
        var patterns = PRESET_PATTERNS[preset] || [new RegExp(preset, "i")];

        if (preset === "mp4High" || preset === "mp4Web") {
            var candidatesWithMbps = [];
            var candidatesWithoutMbps = [];
            var seen = {};

            for (var p = 0; p < patterns.length; p++) {
                var regex = patterns[p];
                for (var t = 0; t < templates.length; t++) {
                    var candidate = templates[t];
                    if (!seen[candidate] && regex.test(candidate)) {
                        seen[candidate] = true;
                        var mbpsVal = extractMbps(candidate);
                        if (mbpsVal !== null) {
                            candidatesWithMbps.push({ name: candidate, mbps: mbpsVal, patternIndex: p });
                        } else {
                            candidatesWithoutMbps.push({ name: candidate, patternIndex: p });
                        }
                    }
                }
            }

            if (candidatesWithMbps.length > 0) {
                if (preset === "mp4High") {
                    // Sort descending: highest Mbps first
                    candidatesWithMbps.sort(function (a, b) { return b.mbps - a.mbps; });
                } else {
                    // Sort ascending: lowest Mbps first
                    candidatesWithMbps.sort(function (a, b) { return a.mbps - b.mbps; });
                }
                return {
                    name: candidatesWithMbps[0].name,
                    isAeBridge: false,
                    mbps: candidatesWithMbps[0].mbps
                };
            }

            if (candidatesWithoutMbps.length > 0) {
                // Preserves pattern priority
                candidatesWithoutMbps.sort(function (a, b) { return a.patternIndex - b.patternIndex; });
                return {
                    name: candidatesWithoutMbps[0].name,
                    isAeBridge: false,
                    mbps: null
                };
            }

            return null;
        }

        // Other presets (prores, pngSequence, wav, etc.)
        for (var p2 = 0; p2 < patterns.length; p2++) {
            var regex2 = patterns[p2];
            for (var t2 = 0; t2 < templates.length; t2++) {
                if (regex2.test(templates[t2])) {
                    return {
                        name: templates[t2],
                        isAeBridge: false,
                        mbps: null
                    };
                }
            }
        }
        return null;
    }

    // 1. ae_list_output_templates
    function listOutputTemplates(params) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }

        var dummyComp = null;
        var createdDummy = false;

        for (var i = 1; i <= app.project.numItems; i++) {
            if (app.project.items[i] instanceof CompItem) {
                dummyComp = app.project.items[i];
                break;
            }
        }

        if (!dummyComp) {
            dummyComp = app.project.items.addComp("__tmp_tpl_check__", 100, 100, 1, 1, 24);
            createdDummy = true;
        }

        var rqItem = null;
        try {
            rqItem = app.project.renderQueue.items.add(dummyComp);
            var om = rqItem.outputModule(1);
            var omTemplates = [];
            for (var o = 0; o < om.templates.length; o++) {
                omTemplates.push(om.templates[o]);
            }
            var rsTemplates = [];
            for (var r = 0; r < rqItem.templates.length; r++) {
                rsTemplates.push(rqItem.templates[r]);
            }
            return {
                outputModuleTemplates: omTemplates,
                renderSettingsTemplates: rsTemplates,
                supportedPresets: [
                    "mp4High",
                    "mp4Web",
                    "prores422",
                    "proresProxy",
                    "prores4444Alpha",
                    "pngSequence",
                    "pngAlphaSequence",
                    "wav"
                ]
            };
        } finally {
            if (rqItem) {
                try { rqItem.remove(); } catch (eR) {}
            }
            if (createdDummy && dummyComp) {
                try { dummyComp.remove(); } catch (eD) {}
            }
        }
    }

    // 2. ae_render
    function renderComp(params) {
        if (!params || !params.preset) {
            throw new Error("preset parameter is required for ae_render ('mp4High', 'mp4Web', 'prores422', 'proresProxy', 'prores4444Alpha', 'pngSequence', 'pngAlphaSequence', 'wav').");
        }
        if (!params.outputPath) {
            throw new Error("outputPath parameter is required for ae_render.");
        }

        var comp = findComp(params.compRef);
        var preset = String(params.preset);
        var mode = params.mode === "ae" ? "ae" : "ame";
        var workAreaOnly = params.workAreaOnly !== false;

        var targetFile = new File(cleanPath(params.outputPath));
        if (targetFile.parent && !targetFile.parent.exists) {
            targetFile.parent.create();
        }

        var rqItem = app.project.renderQueue.items.add(comp);
        var matchedTemplate = null;

        try {
            if (workAreaOnly) {
                rqItem.timeSpanStart = comp.workAreaStart;
                rqItem.timeSpanDuration = comp.workAreaDuration;
            } else {
                rqItem.timeSpanStart = 0;
                rqItem.timeSpanDuration = comp.duration;
            }

            var om = rqItem.outputModule(1);
            var matchResult = findTemplateForPreset(om, preset);
            matchedTemplate = matchResult ? matchResult.name : null;
            var warningMsg = null;

            if (preset === "mp4High" && matchResult && !matchResult.isAeBridge) {
                if (matchResult.mbps === null || matchResult.mbps < 20) {
                    warningMsg = "Render template '" + matchedTemplate + "' " +
                        (matchResult.mbps !== null ? "is " + matchResult.mbps + " Mbps, which is under 20 Mbps" : "has no high bitrate specified") +
                        ". For optimal broadcast quality, please create the 'AE Bridge H264 High' output module template. See docs/troubleshooting.md#8-creating-custom-h264-render-templates-ae-bridge-h264-high for step-by-step instructions.";
                }
            }

            if (matchedTemplate) {
                try {
                    om.applyTemplate(matchedTemplate);
                } catch (eTpl) {}
            }

            om.file = targetFile;

            var resultPayload = {
                compId: comp.id,
                compName: comp.name,
                preset: preset,
                matchedTemplate: matchedTemplate,
                templateName: matchedTemplate,
                mode: mode,
                status: mode === "ame" ? "queued_in_ame" : "completed",
                outputPath: cleanPath(targetFile.fsName),
                workAreaOnly: workAreaOnly,
                duration: workAreaOnly ? comp.workAreaDuration : comp.duration
            };
            if (warningMsg) {
                resultPayload.warning = warningMsg;
            }

            if (mode === "ame") {
                app.project.renderQueue.queueInAME(true);
                // Remove from AE queue since it was transferred to AME
                try { rqItem.remove(); } catch (eRemAme) {}
                rqItem = null;

                return resultPayload;
            } else {
                // v2.2: Synchronous app.project.renderQueue.render() is removed so AE and the
                // bridge can never freeze. Clean up the temporary RenderQueueItem cleanly.
                try { rqItem.remove(); } catch (eRemBlock) {}
                rqItem = null;
                throw new Error(
                    "Synchronous in-AE renderQueue.render() is disabled in v2.2 because it blocks After Effects and hangs the bridge. Use mode='aerender' (non-blocking background render) or mode='ame'."
                );
            }
        } catch (errRender) {
            if (rqItem) {
                try { rqItem.remove(); } catch (eClean) {}
            }
            throw errRender;
        }
    }

    function copyStringArray(arr) {
        var out = [];
        if (!arr) return out;
        try {
            for (var i = 0; i < arr.length; i++) {
                out.push(String(arr[i]));
            }
        } catch (e) {}
        return out;
    }

    function getRQItem(rq, index) {
        var idx = Number(index);
        if (isNaN(idx) || idx < 1 || idx > rq.numItems || Math.floor(idx) !== idx) {
            throw new Error("Render queue item index " + index + " out of range (1-" + rq.numItems + ").");
        }
        return (typeof rq.item === "function") ? rq.item(idx) : rq.items[idx];
    }

    function getOutputModule(rqItem, omIndex) {
        var idx = (omIndex === undefined || omIndex === null) ? 1 : Number(omIndex);
        var count = rqItem.numOutputModules || 0;
        if (isNaN(idx) || idx < 1 || idx > count || Math.floor(idx) !== idx) {
            throw new Error("Output module index " + idx + " out of range (1-" + count + ").");
        }
        return rqItem.outputModule(idx);
    }

    function mapRQItemStatus(status) {
        if (typeof RQItemStatus !== "undefined") {
            if (status === RQItemStatus.QUEUED) return "QUEUED";
            if (status === RQItemStatus.UNQUEUED) return "UNQUEUED";
            if (status === RQItemStatus.NEEDS_OUTPUT) return "NEEDS_OUTPUT";
            if (status === RQItemStatus.WILL_CONTINUE) return "WILL_CONTINUE";
            if (status === RQItemStatus.RENDERING) return "RENDERING";
            if (status === RQItemStatus.USER_STOPPED) return "USER_STOPPED";
            if (status === RQItemStatus.ERR_STOPPED) return "ERR_STOPPED";
            if (status === RQItemStatus.DONE) return "DONE";
        }
        if (typeof status === "string") {
            return status;
        }
        return "UNKNOWN";
    }

    function mapLogType(logType) {
        if (typeof LogType !== "undefined") {
            if (logType === LogType.ERRORS_ONLY) return "ERRORS_ONLY";
            if (logType === LogType.ERRORS_AND_SETTINGS) return "ERRORS_AND_SETTINGS";
            if (logType === LogType.ERRORS_AND_PER_FRAME_INFO) return "ERRORS_AND_PER_FRAME_INFO";
        }
        if (logType === undefined || logType === null) return null;
        if (typeof logType === "string") return logType;
        return String(logType);
    }

    function mapPostRenderAction(action) {
        if (typeof PostRenderAction !== "undefined") {
            if (action === PostRenderAction.NONE) return "NONE";
            if (action === PostRenderAction.IMPORT) return "IMPORT";
            if (action === PostRenderAction.IMPORT_AND_REPLACE_USAGE) return "IMPORT_AND_REPLACE_USAGE";
            if (action === PostRenderAction.SET_PROXY) return "SET_PROXY";
        }
        if (action === undefined || action === null) return "NONE";
        if (typeof action === "string") return action;
        return String(action);
    }

    function resolvePostRenderActionEnum(name) {
        var key = String(name);
        if (typeof PostRenderAction === "undefined") {
            throw new Error("PostRenderAction enum is not available in this After Effects runtime.");
        }
        if (key === "NONE") return PostRenderAction.NONE;
        if (key === "IMPORT") return PostRenderAction.IMPORT;
        if (key === "IMPORT_AND_REPLACE_USAGE") return PostRenderAction.IMPORT_AND_REPLACE_USAGE;
        if (key === "SET_PROXY") return PostRenderAction.SET_PROXY;
        throw new Error("Invalid postRenderAction '" + key + "'. Expected NONE, IMPORT, IMPORT_AND_REPLACE_USAGE, or SET_PROXY.");
    }

    function serializeOutputModule(om, omIndex) {
        var filePath = null;
        try {
            if (om.file) {
                filePath = cleanPath(om.file.fsName || om.file.fullName || String(om.file));
            }
        } catch (eFile) {
            filePath = null;
        }
        var postAction = "NONE";
        try {
            postAction = mapPostRenderAction(om.postRenderAction);
        } catch (ePra) {}
        var omName = null;
        try {
            omName = om.name;
        } catch (eName) {}
        return {
            index: omIndex,
            name: omName,
            file: filePath,
            postRenderAction: postAction,
            templates: copyStringArray(om.templates)
        };
    }

    function serializeRQItem(rqItem, itemIndex) {
        var compName = null;
        var compId = null;
        try {
            if (rqItem.comp) {
                compName = rqItem.comp.name;
                compId = rqItem.comp.id;
            }
        } catch (eComp) {}

        var outputModules = [];
        var numOM = rqItem.numOutputModules || 0;
        for (var m = 1; m <= numOM; m++) {
            var om = rqItem.outputModule(m);
            outputModules.push(serializeOutputModule(om, m));
        }

        var logTypeVal = null;
        try {
            logTypeVal = mapLogType(rqItem.logType);
        } catch (eLog) {}

        return {
            index: itemIndex,
            compName: compName,
            compId: compId,
            status: mapRQItemStatus(rqItem.status),
            render: !!rqItem.render,
            timeSpanStart: rqItem.timeSpanStart,
            timeSpanDuration: rqItem.timeSpanDuration,
            logType: logTypeVal,
            templates: copyStringArray(rqItem.templates),
            outputModules: outputModules
        };
    }

    // 3. ae_list_render_queue (read-only)
    function listRenderQueue(params) {
        if (!app.project || !app.project.renderQueue) {
            throw new Error("No active After Effects project or render queue found.");
        }
        var rq = app.project.renderQueue;
        var numItems = rq.numItems || 0;
        var items = [];
        for (var i = 1; i <= numItems; i++) {
            var rqItem = getRQItem(rq, i);
            items.push(serializeRQItem(rqItem, i));
        }
        return {
            rendering: !!rq.rendering,
            canQueueInAME: (typeof rq.canQueueInAME !== "undefined") ? !!rq.canQueueInAME : false,
            numItems: numItems,
            items: items
        };
    }

    // 4. ae_manage_render_queue
    function manageRenderQueue(params) {
        if (!app.project || !app.project.renderQueue) {
            throw new Error("No active After Effects project or render queue found.");
        }
        if (!params || !params.action) {
            throw new Error("action parameter is required for ae_manage_render_queue.");
        }

        var rq = app.project.renderQueue;
        var action = String(params.action);

        // Non-undoable render queue control actions (do not open undo group)
        if (action === "stop") {
            if (params.confirm !== true) {
                throw new Error("Destructive action 'stop' blocked for 'ae_manage_render_queue': pass confirm=true to proceed.");
            }
            var wasRendering = !!rq.rendering;
            rq.stopRendering();
            return {
                action: "stop",
                wasRendering: wasRendering,
                rendering: !!rq.rendering
            };
        }

        if (action === "pause") {
            var paused = (params.paused !== undefined) ? !!params.paused : true;
            rq.pauseRendering(paused);
            return {
                action: "pause",
                paused: paused,
                rendering: !!rq.rendering
            };
        }

        if (action === "queueInAME") {
            var canQueue = (typeof rq.canQueueInAME !== "undefined") ? !!rq.canQueueInAME : false;
            if (!canQueue) {
                throw new Error("Cannot queue in Adobe Media Encoder: app.project.renderQueue.canQueueInAME is false. Ensure at least one render queue item is queued with a valid output module.");
            }
            var renderImmediately = (params.renderImmediately === true);
            rq.queueInAME(renderImmediately);
            return {
                action: "queueInAME",
                queued: true,
                renderImmediately: renderImmediately,
                numItems: rq.numItems || 0
            };
        }

        // Undoable render queue item mutations
        if (action === "setQueued") {
            if (typeof params.queued !== "boolean") {
                throw new Error("queued (boolean) is required for action='setQueued'.");
            }
            var rawTargets = [];
            if (params.itemIndices && params.itemIndices.length > 0) {
                for (var si = 0; si < params.itemIndices.length; si++) {
                    rawTargets.push(Number(params.itemIndices[si]));
                }
            } else if (params.itemIndex !== undefined && params.itemIndex !== null) {
                rawTargets.push(Number(params.itemIndex));
            } else {
                throw new Error("itemIndex or itemIndices is required for action='setQueued'.");
            }

            // Deduplicate and pre-validate all indices
            var seenSet = {};
            var targets = [];
            for (var st = 0; st < rawTargets.length; st++) {
                var tIdx = rawTargets[st];
                getRQItem(rq, tIdx);
                if (!seenSet[tIdx]) {
                    seenSet[tIdx] = true;
                    targets.push(tIdx);
                }
            }

            var updated = [];
            app.beginUndoGroup("AE Bridge: ae_manage_render_queue");
            try {
                for (var u = 0; u < targets.length; u++) {
                    var uIdx = targets[u];
                    var uItem = getRQItem(rq, uIdx);
                    uItem.render = params.queued;
                    updated.push({
                        index: uIdx,
                        compName: uItem.comp ? uItem.comp.name : null,
                        compId: uItem.comp ? uItem.comp.id : null,
                        render: !!uItem.render,
                        status: mapRQItemStatus(uItem.status)
                    });
                }
            } finally {
                app.endUndoGroup();
            }

            return {
                action: "setQueued",
                queued: params.queued,
                updatedCount: updated.length,
                updated: updated
            };
        }

        if (action === "applyTemplates") {
            if (params.itemIndex === undefined || params.itemIndex === null) {
                throw new Error("itemIndex is required for action='applyTemplates'.");
            }
            var hasRS = params.renderSettingsTemplate !== undefined && params.renderSettingsTemplate !== null && String(params.renderSettingsTemplate) !== "";
            var hasOM = params.outputModuleTemplate !== undefined && params.outputModuleTemplate !== null && String(params.outputModuleTemplate) !== "";
            var hasOut = params.outputPath !== undefined && params.outputPath !== null && String(params.outputPath) !== "";
            var hasPRA = params.postRenderAction !== undefined && params.postRenderAction !== null && String(params.postRenderAction) !== "";

            if (!hasRS && !hasOM && !hasOut && !hasPRA) {
                throw new Error("At least one of renderSettingsTemplate, outputModuleTemplate, outputPath, or postRenderAction is required for action='applyTemplates'.");
            }

            var aIdx = Number(params.itemIndex);
            var omIdx = (params.outputModuleIndex !== undefined && params.outputModuleIndex !== null) ? Number(params.outputModuleIndex) : 1;
            var aItem = getRQItem(rq, aIdx);
            var aOm = getOutputModule(aItem, omIdx);
            var praEnum = hasPRA ? resolvePostRenderActionEnum(params.postRenderAction) : null;

            app.beginUndoGroup("AE Bridge: ae_manage_render_queue");
            try {
                if (hasRS) {
                    aItem.applyTemplate(String(params.renderSettingsTemplate));
                }
                if (hasOM) {
                    aOm.applyTemplate(String(params.outputModuleTemplate));
                }
                if (hasOut) {
                    var outFile = new File(cleanPath(params.outputPath));
                    if (outFile.parent && !outFile.parent.exists) {
                        outFile.parent.create();
                    }
                    aOm.file = outFile;
                }
                if (hasPRA) {
                    aOm.postRenderAction = praEnum;
                }
            } finally {
                app.endUndoGroup();
            }

            var resultingPath = null;
            try {
                if (aOm.file) {
                    resultingPath = cleanPath(aOm.file.fsName || aOm.file.fullName || String(aOm.file));
                }
            } catch (eOutPath) {}

            return {
                action: "applyTemplates",
                itemIndex: aIdx,
                compName: aItem.comp ? aItem.comp.name : null,
                compId: aItem.comp ? aItem.comp.id : null,
                status: mapRQItemStatus(aItem.status),
                renderSettingsTemplateApplied: hasRS ? String(params.renderSettingsTemplate) : null,
                outputModuleIndex: omIdx,
                outputModuleTemplateApplied: hasOM ? String(params.outputModuleTemplate) : null,
                outputPath: resultingPath,
                postRenderAction: mapPostRenderAction(aOm.postRenderAction)
            };
        }

        if (action === "remove") {
            if (params.confirm !== true) {
                throw new Error("Destructive action 'remove' blocked for 'ae_manage_render_queue': pass confirm=true to proceed.");
            }
            var rawRemove = [];
            if (params.itemIndices && params.itemIndices.length > 0) {
                for (var ri = 0; ri < params.itemIndices.length; ri++) {
                    rawRemove.push(Number(params.itemIndices[ri]));
                }
            } else if (params.itemIndex !== undefined && params.itemIndex !== null) {
                rawRemove.push(Number(params.itemIndex));
            } else {
                throw new Error("itemIndices (or itemIndex) is required for action='remove'.");
            }

            // Pre-validate all indices and deduplicate before removing in descending order
            var seenRem = {};
            var uniqueRem = [];
            for (var rCheck = 0; rCheck < rawRemove.length; rCheck++) {
                var rIdx = rawRemove[rCheck];
                getRQItem(rq, rIdx);
                if (!seenRem[rIdx]) {
                    seenRem[rIdx] = true;
                    uniqueRem.push(rIdx);
                }
            }
            uniqueRem.sort(function (a, b) { return b - a; });

            var removed = [];
            app.beginUndoGroup("AE Bridge: ae_manage_render_queue");
            try {
                for (var rDel = 0; rDel < uniqueRem.length; rDel++) {
                    var delIdx = uniqueRem[rDel];
                    var delItem = getRQItem(rq, delIdx);
                    removed.push({
                        index: delIdx,
                        compName: delItem.comp ? delItem.comp.name : null,
                        compId: delItem.comp ? delItem.comp.id : null,
                        status: mapRQItemStatus(delItem.status)
                    });
                    delItem.remove();
                }
            } finally {
                app.endUndoGroup();
            }

            return {
                action: "remove",
                removedCount: removed.length,
                removed: removed,
                remainingItems: rq.numItems || 0
            };
        }

        if (action === "clear") {
            if (params.confirm !== true) {
                throw new Error("Destructive action 'clear' blocked for 'ae_manage_render_queue': pass confirm=true to proceed.");
            }
            var doneOnly = (params.doneOnly === true);
            var cleared = [];

            app.beginUndoGroup("AE Bridge: ae_manage_render_queue");
            try {
                for (var c = rq.numItems; c >= 1; c--) {
                    var cItem = getRQItem(rq, c);
                    var cStatus = mapRQItemStatus(cItem.status);
                    var shouldRemove = !doneOnly ||
                        cStatus === "DONE" ||
                        cStatus === "USER_STOPPED" ||
                        cStatus === "ERR_STOPPED";
                    if (shouldRemove) {
                        cleared.push({
                            index: c,
                            compName: cItem.comp ? cItem.comp.name : null,
                            compId: cItem.comp ? cItem.comp.id : null,
                            status: cStatus
                        });
                        cItem.remove();
                    }
                }
            } finally {
                app.endUndoGroup();
            }

            return {
                action: "clear",
                doneOnly: doneOnly,
                removedCount: cleared.length,
                removed: cleared,
                remainingItems: rq.numItems || 0
            };
        }

        if (action === "cleanupOrphans") {
            var cleaned = [];
            app.beginUndoGroup("AE Bridge: ae_manage_render_queue cleanupOrphans");
            try {
                for (var co = rq.numItems; co >= 1; co--) {
                    var coItem = getRQItem(rq, co);
                    var coStatus = mapRQItemStatus(coItem.status);
                    if (
                        coStatus === "NEEDS_OUTPUT" ||
                        coStatus === "UNQUEUED" ||
                        coStatus === "USER_STOPPED" ||
                        coStatus === "ERR_STOPPED" ||
                        coStatus === "DONE"
                    ) {
                        cleaned.push({
                            index: co,
                            compName: coItem.comp ? coItem.comp.name : null,
                            compId: coItem.comp ? coItem.comp.id : null,
                            status: coStatus
                        });
                        coItem.remove();
                    }
                }
            } finally {
                app.endUndoGroup();
            }
            return {
                action: "cleanupOrphans",
                cleanedCount: cleaned.length,
                cleaned: cleaned,
                remainingItems: rq.numItems || 0
            };
        }

        throw new Error("Unsupported action '" + action + "' for ae_manage_render_queue. Expected one of: setQueued, applyTemplates, remove, clear, cleanupOrphans, stop, pause, queueInAME.");
    }

    // 5. ae_save_output_template
    function saveOutputTemplate(params) {
        if (!app.project || !app.project.renderQueue) {
            throw new Error("No active After Effects project or render queue found.");
        }
        if (!params || params.itemIndex === undefined || params.itemIndex === null) {
            throw new Error("itemIndex parameter is required for ae_save_output_template.");
        }
        var rawName = (params.templateName !== undefined && params.templateName !== null) ? String(params.templateName) : "";
        var tplName = rawName.replace(/^\s+|\s+$/g, "");
        if (!tplName) {
            throw new Error("templateName parameter must be a non-empty string for ae_save_output_template.");
        }

        var rq = app.project.renderQueue;
        var itemIdx = Number(params.itemIndex);
        var omIdx = (params.outputModuleIndex !== undefined && params.outputModuleIndex !== null) ? Number(params.outputModuleIndex) : 1;
        var rqItem = getRQItem(rq, itemIdx);
        var om = getOutputModule(rqItem, omIdx);

        app.beginUndoGroup("AE Bridge: ae_save_output_template");
        try {
            om.saveAsTemplate(tplName);
        } finally {
            app.endUndoGroup();
        }

        return {
            saved: true,
            templateName: tplName,
            itemIndex: itemIdx,
            outputModuleIndex: omIdx,
            compName: rqItem.comp ? rqItem.comp.name : null,
            compId: rqItem.comp ? rqItem.comp.id : null,
            templates: copyStringArray(om.templates)
        };
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_list_output_templates = listOutputTemplates;
    h.listOutputTemplates = listOutputTemplates;
    h.ae_render = renderComp;
    h.renderComp = renderComp;
    h.ae_list_render_queue = listRenderQueue;
    h.listRenderQueue = listRenderQueue;
    h.ae_manage_render_queue = manageRenderQueue;
    h.manageRenderQueue = manageRenderQueue;
    h.ae_save_output_template = saveOutputTemplate;
    h.saveOutputTemplate = saveOutputTemplate;
})();
