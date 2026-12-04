// AE Bridge ExtendScript Dispatcher

(function () {
    var scriptFolder = File($.fileName).parent;
    var jsonFile = File(scriptFolder.fsName + "/json.jsx");
    if (jsonFile.exists) {
        $.evalFile(jsonFile);
    } else {
        throw new Error("json.jsx not found at " + jsonFile.fsName);
    }

    $.global.aeBridge = {
        scriptFolder: scriptFolder,
        handlers: {
            ping: function (params) {
                var proj = app.project;
                return {
                    aeVersion: app.version,
                    projectName: (proj && proj.file) ? proj.file.name : "Untitled",
                    numItems: proj ? proj.numItems : 0
                };
            },

            getProjectInfo: function (params) {
                var proj = app.project;
                if (!proj) return [];

                var comps = [];
                for (var i = 1; i <= proj.numItems; i++) {
                    var item = proj.items[i];
                    if (item instanceof CompItem) {
                        comps.push({
                            id: item.id,
                            name: item.name,
                            duration: item.duration,
                            frameRate: item.frameRate,
                            width: item.width,
                            height: item.height,
                            numLayers: item.numLayers
                        });
                    }
                }
                return comps;
            },

            executeScript: function (params) {
                if (!params || !params.code || typeof params.code !== "string") {
                    throw new Error("Missing code parameter");
                }
                app.beginUndoGroup("AE Bridge Script");
                try {
                    var result = eval(params.code);
                    return String(result);
                } finally {
                    app.endUndoGroup();
                }
            },

            batch: function (params) {
                if (!params || !params.calls || !(params.calls instanceof Array)) {
                    throw new Error("Batch parameter must contain a 'calls' array.");
                }
                var calls = params.calls;
                var results = [];
                var successful = 0;

                // Note: Do NOT wrap the batch loop in an outer app.beginUndoGroup().
                // Individual tool handlers open their own app.beginUndoGroup() / withUndo()
                // calls; After Effects does not support nested undo groups and nesting them
                // corrupts AE's internal sequence state (error 25 :: 8 on post-render teardown).
                for (var i = 0; i < calls.length; i++) {
                    var item = calls[i];
                    if (!item) continue;
                    var methodName = item.tool || item.method;
                    var itemArgs = item.args || item.params || {};

                    if (!methodName || typeof methodName !== "string") {
                        results.push({
                            ok: false,
                            error: "Call at index " + i + " is missing tool name."
                        });
                        continue;
                    }

                    if (!$.global.aeBridge.handlers.hasOwnProperty(methodName)) {
                        results.push({
                            tool: methodName,
                            ok: false,
                            error: "Unknown method: " + methodName
                        });
                        continue;
                    }

                    try {
                        var res = $.global.aeBridge.handlers[methodName](itemArgs);
                        results.push({
                            tool: methodName,
                            ok: true,
                            result: res
                        });
                        successful++;
                    } catch (err) {
                        results.push({
                            tool: methodName,
                            ok: false,
                            error: err ? (err.message || err.toString()) : "Execution error",
                            line: (err && typeof err.line !== "undefined") ? err.line : null
                        });
                    }
                }

                return {
                    total: results.length,
                    successful: successful,
                    failed: results.length - successful,
                    results: results
                };
            },

            ae_batch: function (params) {
                return this.batch(params);
            },

            undo: function (params) {
                var steps = (params && params.steps) ? Number(params.steps) : 1;
                for (var s = 0; s < steps; s++) {
                    app.executeCommand(16);
                }
                return { success: true, stepsUndone: steps };
            },

            ae_undo: function (params) {
                return this.undo(params);
            }
        },

        dispatch: function (method, encodedParams) {
            try {
                var decoded = decodeURIComponent(encodedParams || "");
                var params = decoded ? aeParse(decoded) : {};

                if (!this.handlers.hasOwnProperty(method)) {
                    throw new Error("Unknown method: " + method);
                }

                var res = this.handlers[method](params);
                return aeStringify({ ok: true, result: res });
            } catch (e) {
                return aeStringify({
                    ok: false,
                    error: e ? (e.message || e.toString()) : "Unknown error",
                    errorName: (e && e.name) ? e.name : "ExtendScriptError",
                    line: (e && typeof e.line !== "undefined") ? e.line : null,
                    file: (e && e.fileName) ? File(e.fileName).name : null,
                    stack: (typeof $.stack !== "undefined") ? $.stack : null
                });
            }
        }
    };

    // Load shared helpers and libraries in lib/
    var helpersFile = File(scriptFolder.fsName + "/lib/helpers.jsx");
    if (helpersFile.exists) {
        $.evalFile(helpersFile);
    }
    var libFolder = Folder(scriptFolder.fsName + "/lib");
    if (libFolder.exists) {
        var libFiles = libFolder.getFiles("*.jsx");
        for (var l = 0; l < libFiles.length; l++) {
            var lf = libFiles[l];
            if (lf instanceof File && lf.name !== "helpers.jsx") {
                $.evalFile(lf);
            }
        }
    }

    // Load all tool files in tools/
    var toolsFolder = Folder(scriptFolder.fsName + "/tools");
    if (toolsFolder.exists) {
        var toolFiles = toolsFolder.getFiles();
        for (var i = 0; i < toolFiles.length; i++) {
            var tf = toolFiles[i];
            if (tf instanceof File && /\.jsx$/i.test(tf.name)) {
                $.evalFile(tf);
            }
        }
    }
})();
