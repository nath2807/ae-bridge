// Project Management, Asset Organization, and Script Reloading Tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading project.jsx");
    }

    // 1. ae_save_project
    function saveProject(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }

        var savePath = params && params.path ? cleanPath(params.path) : null;

        if (savePath) {
            var targetFile = new File(savePath);
            if (targetFile.parent && !targetFile.parent.exists) {
                targetFile.parent.create();
            }
            app.project.save(targetFile);
        } else if (app.project.file) {
            app.project.save();
        } else {
            throw new Error("Project is untitled. Please provide a destination 'path' (e.g. Documents/ae-bridge-projects/MyProject.aep).");
        }

        return {
            saved: true,
            path: app.project.file ? cleanPath(app.project.file.fsName) : savePath,
            name: app.project.file ? app.project.file.name : "Untitled"
        };
    }

    // 2. ae_open_project
    function openProject(params) {
        if (!params || !params.path) {
            throw new Error("Project 'path' parameter is required to open a project.");
        }

        var targetFile = new File(cleanPath(params.path));
        if (!targetFile.exists) {
            throw new Error("Project file does not exist: " + targetFile.fsName);
        }

        if (app.project && app.project.dirty && (!params || !params.force)) {
            throw new Error("Current project has unsaved changes. Set force=true to discard changes, or save with ae_save_project first.");
        }

        app.open(targetFile);

        return {
            opened: true,
            path: app.project.file ? cleanPath(app.project.file.fsName) : cleanPath(targetFile.fsName),
            name: app.project.file ? app.project.file.name : targetFile.name,
            numItems: app.project.numItems
        };
    }

    // 3. ae_new_project
    function newProject(params) {
        if (app.project && app.project.dirty && (!params || !params.force)) {
            throw new Error("Current project has unsaved changes. Set force=true to discard changes and create a new project.");
        }

        app.newProject();

        return {
            created: true,
            name: "Untitled",
            numItems: app.project.numItems
        };
    }

    // 4. ae_project_status
    function projectStatus(params) {
        if (!app.project) {
            return {
                path: null,
                name: "None",
                dirty: false,
                numItems: 0,
                numComps: 0,
                numFootage: 0,
                numFolders: 0,
                aeVersion: app.version,
                renderers: []
            };
        }

        var numComps = 0;
        var numFootage = 0;
        var numFolders = 0;

        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.items[i];
            if (item instanceof CompItem) numComps++;
            else if (item instanceof FootageItem) numFootage++;
            else if (item instanceof FolderItem) numFolders++;
        }

        var renderers = ["ADBE Standard 3d", "ADBE Advanced 3d", "ADBE Ernst"];
        if (app.project.activeItem && app.project.activeItem instanceof CompItem && app.project.activeItem.renderers) {
            renderers = app.project.activeItem.renderers;
        }

        return {
            path: app.project.file ? cleanPath(app.project.file.fsName) : null,
            name: app.project.file ? app.project.file.name : "Untitled",
            dirty: !!app.project.dirty,
            numItems: app.project.numItems,
            numComps: numComps,
            numFootage: numFootage,
            numFolders: numFolders,
            aeVersion: app.version,
            renderers: renderers
        };
    }

    // 5. ae_organize_project
    function organizeProject(params) {
        return withUndo("Organize Project Bins", function () {
            if (!app.project) {
                throw new Error("No active project found in After Effects.");
            }

            // Detect precomps (comps used as source layers inside other comps)
            var precompIds = {};
            for (var c = 1; c <= app.project.numItems; c++) {
                var cItem = app.project.items[c];
                if (cItem instanceof CompItem) {
                    for (var l = 1; l <= cItem.numLayers; l++) {
                        var lyr = cItem.layer(l);
                        if (lyr.source && lyr.source instanceof CompItem) {
                            precompIds[lyr.source.id] = true;
                        }
                    }
                }
            }

            var compsFolder = findFolder("Comps", true);
            var precompsFolder = findFolder("Precomps", true);
            var footageFolder = findFolder("Footage", true);
            var audioFolder = findFolder("Audio", true);
            var imagesFolder = findFolder("Images", true);
            var solidsFolder = findFolder("Solids", true);

            var orgFolderIds = {
                comps: compsFolder.id,
                precomps: precompsFolder.id,
                footage: footageFolder.id,
                audio: audioFolder.id,
                images: imagesFolder.id,
                solids: solidsFolder.id
            };

            var counts = {
                Comps: 0,
                Precomps: 0,
                Footage: 0,
                Audio: 0,
                Images: 0,
                Solids: 0
            };

            // Collect non-folder items to move
            var itemsToOrganize = [];
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.items[i];
                if (it instanceof FolderItem) continue;

                // If already inside one of our organization bins, skip
                var isAlreadyInBin = false;
                if (it.parentFolder) {
                    for (var k in orgFolderIds) {
                        if (it.parentFolder.id === orgFolderIds[k]) {
                            isAlreadyInBin = true;
                            break;
                        }
                    }
                }
                if (!isAlreadyInBin) {
                    itemsToOrganize.push(it);
                }
            }

            for (var j = 0; j < itemsToOrganize.length; j++) {
                var itemToMove = itemsToOrganize[j];

                if (itemToMove instanceof CompItem) {
                    if (precompIds[itemToMove.id]) {
                        itemToMove.parentFolder = precompsFolder;
                        counts.Precomps++;
                    } else {
                        itemToMove.parentFolder = compsFolder;
                        counts.Comps++;
                    }
                } else if (itemToMove instanceof FootageItem) {
                    if (itemToMove.mainSource && itemToMove.mainSource instanceof SolidSource) {
                        itemToMove.parentFolder = solidsFolder;
                        counts.Solids++;
                    } else if (itemToMove.hasAudio && !itemToMove.hasVideo) {
                        itemToMove.parentFolder = audioFolder;
                        counts.Audio++;
                    } else if (itemToMove.duration === 0 || (itemToMove.file && /\.(png|jpg|jpeg|psd|ai|tiff|tif|svg)$/i.test(itemToMove.file.name))) {
                        itemToMove.parentFolder = imagesFolder;
                        counts.Images++;
                    } else {
                        itemToMove.parentFolder = footageFolder;
                        counts.Footage++;
                    }
                }
            }

            return {
                organized: true,
                counts: counts
            };
        });
    }

    // 6. ae_reduce_project
    function reduceProject(params) {
        return withUndo("Reduce Project", function () {
            if (!app.project) {
                throw new Error("No active project found in After Effects.");
            }
            if (!params || !params.keepComps || !params.keepComps.length) {
                throw new Error("keepComps array is required specifying compositions to preserve.");
            }

            var compsToKeep = [];
            for (var i = 0; i < params.keepComps.length; i++) {
                var c = findComp(params.keepComps[i]);
                compsToKeep.push(c);
            }

            app.project.reduceProject(compsToKeep);

            return {
                reduced: true,
                remainingItems: app.project.numItems
            };
        });
    }

    // 7. ae_reload_tools
    function reloadTools(params) {
        var scriptFolder = null;
        if ($.global.aeBridge && $.global.aeBridge.scriptFolder) {
            scriptFolder = $.global.aeBridge.scriptFolder;
        } else if ($.fileName) {
            var f = File($.fileName);
            if (f && f.parent) {
                scriptFolder = f.parent.name === "tools" ? f.parent.parent : f.parent;
            }
        }
        if (!scriptFolder || !scriptFolder.exists) {
            var appDataExt = Folder(Folder.userData.fsName + "/Adobe/CEP/extensions/com.aebridge/jsx");
            if (appDataExt.exists) {
                scriptFolder = appDataExt;
            }
        }
        if (!scriptFolder || !scriptFolder.exists) {
            throw new Error("Could not determine jsx folder path for ae_reload_tools.");
        }
        var reloadedFiles = [];

        var helpersFile = File(scriptFolder.fsName + "/lib/helpers.jsx");
        if (helpersFile.exists) {
            $.evalFile(helpersFile);
            reloadedFiles.push("lib/helpers.jsx");
        }
        var libFolder = Folder(scriptFolder.fsName + "/lib");
        if (libFolder.exists) {
            var libFiles = libFolder.getFiles("*.jsx");
            for (var l = 0; l < libFiles.length; l++) {
                var lf = libFiles[l];
                if (lf instanceof File && lf.name !== "helpers.jsx") {
                    try {
                        $.evalFile(lf);
                        reloadedFiles.push("lib/" + lf.name);
                    } catch (eLib) {
                        reloadedFiles.push("lib/" + lf.name + " (ERROR: " + eLib.message + ")");
                    }
                }
            }
        }

        var toolsFolder = Folder(scriptFolder.fsName + "/tools");

        if (toolsFolder.exists) {
            var files = toolsFolder.getFiles("*.jsx");
            for (var i = 0; i < files.length; i++) {
                var f = files[i];
                if (f instanceof File) {
                    try {
                        $.evalFile(f);
                        reloadedFiles.push(f.name);
                    } catch (e) {
                        reloadedFiles.push(f.name + " (ERROR: " + e.message + ")");
                    }
                }
            }
        }

        return {
            reloaded: true,
            count: reloadedFiles.length,
            files: reloadedFiles
        };
    }

    // 8. ae_checkpoint
    function createCheckpoint(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }

        if (!app.project.file) {
            var fallbackPath = params && params.defaultPath ? params.defaultPath : null;
            saveProject({ path: fallbackPath });
        }

        var curFile = app.project.file;
        var pName = curFile.name.replace(/\.aep$/i, "");
        var checkpointsFolder = new Folder(curFile.parent.fsName + "/" + pName + "_checkpoints");
        if (!checkpointsFolder.exists) {
            checkpointsFolder.create();
        }

        var now = new Date();
        var pad = function (n) { return (n < 10 ? "0" : "") + n; };
        var ts = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
        var rawLabel = (params && params.label) ? String(params.label) : "checkpoint";
        var safeLabel = rawLabel.replace(/[^\w\s-]/g, "_").replace(/\s+/g, "_");
        var cpFile = new File(checkpointsFolder.fsName + "/" + ts + "_" + safeLabel + ".aep");

        app.project.save(cpFile);
        // Switch back immediately to original active project file
        app.project.save(curFile);

        return {
            checkpointPath: cleanPath(cpFile.fsName),
            checkpointName: cpFile.name,
            timestamp: ts,
            label: safeLabel,
            activeProjectFile: cleanPath(curFile.fsName)
        };
    }

    // 9. ae_list_checkpoints
    function listCheckpoints(params) {
        if (!app.project || !app.project.file) {
            return { checkpoints: [], projectPath: null };
        }

        var curFile = app.project.file;
        var pName = curFile.name.replace(/\.aep$/i, "");
        var checkpointsFolder = new Folder(curFile.parent.fsName + "/" + pName + "_checkpoints");

        if (!checkpointsFolder.exists) {
            return {
                checkpoints: [],
                folder: cleanPath(checkpointsFolder.fsName),
                activeProjectFile: cleanPath(curFile.fsName)
            };
        }

        var files = checkpointsFolder.getFiles("*.aep");
        var results = [];

        for (var i = 0; i < files.length; i++) {
            var f = files[i];
            if (f instanceof File) {
                var m = f.name.match(/^(\d{8}_\d{6})_(.+)\.aep$/i);
                results.push({
                    name: f.name,
                    path: cleanPath(f.fsName),
                    timestamp: m ? m[1] : null,
                    label: m ? m[2] : f.name,
                    sizeBytes: f.length,
                    modified: f.modified ? f.modified.toString() : null
                });
            }
        }

        // Sort latest first
        results.sort(function (a, b) {
            if (a.name > b.name) return -1;
            if (a.name < b.name) return 1;
            return 0;
        });

        return {
            folder: cleanPath(checkpointsFolder.fsName),
            activeProjectFile: cleanPath(curFile.fsName),
            totalCheckpoints: results.length,
            checkpoints: results
        };
    }

    // 10. ae_restore_checkpoint
    function restoreCheckpoint(params) {
        if (!params || !params.file) {
            throw new Error("Checkpoint 'file' parameter (name or full path) is required.");
        }

        var targetFile = new File(cleanPath(params.file));

        if (!targetFile.exists && app.project && app.project.file) {
            var pName = app.project.file.name.replace(/\.aep$/i, "");
            var testFolder = app.project.file.parent.fsName + "/" + pName + "_checkpoints/";
            var altFile = new File(testFolder + params.file);
            if (altFile.exists) {
                targetFile = altFile;
            }
        }

        if (!targetFile.exists) {
            throw new Error("Checkpoint file not found: " + targetFile.fsName);
        }

        if (app.project && app.project.dirty && (!params || !params.force)) {
            throw new Error("Current project has unsaved changes. Set force=true to discard changes and restore checkpoint.");
        }

        app.open(targetFile);

        return {
            restored: true,
            path: cleanPath(app.project.file.fsName),
            name: app.project.file.name
        };
    }

    // ---- Shared ES3 version/feature helpers ----
    function parseAeVersion(versionStr) {
        var raw = String(versionStr || (typeof app !== "undefined" && app.version ? app.version : "0.0"));
        var match = raw.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
        if (!match) {
            return { major: 0, minor: 0, patch: 0, raw: raw };
        }
        return {
            major: parseInt(match[1], 10) || 0,
            minor: parseInt(match[2], 10) || 0,
            patch: parseInt(match[3], 10) || 0,
            raw: raw
        };
    }

    function aeVersionAtLeast(minMajor, minMinor) {
        var v = parseAeVersion(app.version);
        var reqMajor = Number(minMajor) || 0;
        var reqMinor = Number(minMinor) || 0;
        if (v.major !== reqMajor) {
            return v.major > reqMajor;
        }
        return v.minor >= reqMinor;
    }

    function formatUnsupportedAeError(feature, minVersion) {
        return "unsupported in AE " + String(app.version) + ": " + feature + " requires AE " + minVersion + "+";
    }

    function getProjectItemType(item) {
        if (item instanceof FolderItem) return "folder";
        if (item instanceof CompItem) return "comp";
        if (item instanceof FootageItem) return "footage";
        return "item";
    }

    function isDescendantFolder(candidateParent, folderItem) {
        var cur = candidateParent;
        while (cur) {
            if (cur === folderItem || (cur.id !== undefined && cur.id === folderItem.id)) {
                return true;
            }
            if (!cur.parentFolder || cur.parentFolder === cur) {
                break;
            }
            cur = cur.parentFolder;
        }
        return false;
    }

    // 11. ae_cleanup_project
    function cleanupProject(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }
        var action = params && params.action ? String(params.action) : "consolidate";
        if (action !== "removeUnused" && action !== "consolidate" && action !== "all") {
            throw new Error("Invalid cleanup action: '" + action + "'. Expected 'removeUnused', 'consolidate', or 'all'.");
        }

        return withUndo("AE Bridge: ae_cleanup_project", function () {
            var itemsBefore = app.project.numItems;
            var removedCount = 0;
            var consolidated = false;
            var consolidatedCount = 0;

            if (action === "removeUnused" || action === "all") {
                var removed = app.project.removeUnusedFootage();
                removedCount = (typeof removed === "number" && !isNaN(removed)) ? removed : 0;
            }

            if (action === "consolidate" || action === "all") {
                var merged = app.project.consolidateFootage();
                consolidated = true;
                consolidatedCount = (typeof merged === "number" && !isNaN(merged)) ? merged : 0;
            }

            return {
                action: action,
                removedCount: removedCount,
                consolidated: consolidated,
                consolidatedCount: consolidatedCount,
                itemsBefore: itemsBefore,
                itemsAfter: app.project.numItems
            };
        });
    }

    // 12. ae_get_project_color_settings
    function getProjectColorSettings(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }

        var includeProfiles = !(params && params.includeProfiles === false);
        var profileFilter = (params && params.profileFilter) ? String(params.profileFilter).toLowerCase() : "";

        var listSupported = (typeof app.project.listColorProfiles === "function");
        var listReason = listSupported ? null : formatUnsupportedAeError("app.project.listColorProfiles", "16.0");
        var allProfiles = [];
        var returnedProfiles = [];

        if (listSupported) {
            var rawProfiles = app.project.listColorProfiles();
            if (rawProfiles && rawProfiles.length) {
                for (var i = 0; i < rawProfiles.length; i++) {
                    var prof = String(rawProfiles[i]);
                    allProfiles.push(prof);
                    if (includeProfiles) {
                        if (!profileFilter || prof.toLowerCase().indexOf(profileFilter) !== -1) {
                            returnedProfiles.push(prof);
                        }
                    }
                }
            }
        }

        var workingGamma = null;
        try {
            if (typeof app.project.workingGamma !== "undefined") {
                workingGamma = app.project.workingGamma;
            }
        } catch (eGamma) {}

        var linearizeWorkingSpace = null;
        try {
            if (typeof app.project.linearizeWorkingSpace !== "undefined") {
                linearizeWorkingSpace = !!app.project.linearizeWorkingSpace;
            }
        } catch (eLinWS) {}

        var linearBlending = null;
        try {
            if (typeof app.project.linearBlending !== "undefined") {
                linearBlending = !!app.project.linearBlending;
            }
        } catch (eLinBlend) {}

        var compensateSceneReferred = null;
        try {
            if (typeof app.project.compensateForSceneReferredProfiles !== "undefined") {
                compensateSceneReferred = !!app.project.compensateForSceneReferredProfiles;
            }
        } catch (eScene) {}

        return {
            bitsPerChannel: app.project.bitsPerChannel,
            workingSpace: (typeof app.project.workingSpace === "string") ? app.project.workingSpace : "",
            workingGamma: workingGamma,
            linearizeWorkingSpace: linearizeWorkingSpace,
            linearBlending: linearBlending,
            compensateForSceneReferredProfiles: compensateSceneReferred,
            listColorProfilesSupported: listSupported,
            listColorProfilesReason: listReason,
            totalProfiles: allProfiles.length,
            profileCount: returnedProfiles.length,
            colorProfiles: returnedProfiles,
            aeVersion: app.version
        };
    }

    // 13. ae_set_project_color_settings
    function setProjectColorSettings(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }
        if (!params || (
            params.bitsPerChannel === undefined &&
            params.workingSpace === undefined &&
            params.linearizeWorkingSpace === undefined &&
            params.linearBlending === undefined &&
            params.workingGamma === undefined
        )) {
            throw new Error("At least one color setting must be specified (bitsPerChannel, workingSpace, linearizeWorkingSpace, linearBlending, or workingGamma).");
        }

        return withUndo("AE Bridge: ae_set_project_color_settings", function () {
            if (params.bitsPerChannel !== undefined) {
                var bpc = Number(params.bitsPerChannel);
                if (bpc !== 8 && bpc !== 16 && bpc !== 32) {
                    throw new Error("Invalid bitsPerChannel: " + params.bitsPerChannel + ". Must be 8, 16, or 32.");
                }
                app.project.bitsPerChannel = bpc;
            }

            var totalProfiles = 0;
            var availableProfiles = null;
            if (typeof app.project.listColorProfiles === "function") {
                availableProfiles = app.project.listColorProfiles() || [];
                totalProfiles = availableProfiles.length;
            }

            if (params.workingSpace !== undefined) {
                var targetSpace = String(params.workingSpace);
                if (targetSpace.toLowerCase() === "none") {
                    targetSpace = "";
                }
                if (targetSpace !== "" && availableProfiles !== null) {
                    var foundProfile = false;
                    var lowerTarget = targetSpace.toLowerCase();
                    var suggestions = [];
                    for (var i = 0; i < availableProfiles.length; i++) {
                        var pName = String(availableProfiles[i]);
                        if (pName === targetSpace) {
                            foundProfile = true;
                            break;
                        }
                        if (suggestions.length < 5 && pName.toLowerCase().indexOf(lowerTarget) !== -1) {
                            suggestions.push(pName);
                        }
                    }
                    if (!foundProfile) {
                        var hint = suggestions.length > 0
                            ? " Did you mean: " + suggestions.join(", ") + "?"
                            : " Call ae_get_project_color_settings to inspect valid profile names.";
                        throw new Error("Unknown workingSpace color profile: '" + targetSpace + "'." + hint);
                    }
                }
                app.project.workingSpace = targetSpace;
            }

            if (params.workingGamma !== undefined) {
                if (typeof app.project.workingGamma === "undefined") {
                    throw new Error(formatUnsupportedAeError("app.project.workingGamma", "13.2"));
                }
                var gamma = Number(params.workingGamma);
                if (gamma !== 2.2 && gamma !== 2.4) {
                    throw new Error("Invalid workingGamma: " + params.workingGamma + ". Must be 2.2 or 2.4.");
                }
                app.project.workingGamma = gamma;
            }

            if (params.linearizeWorkingSpace !== undefined) {
                if (typeof app.project.linearizeWorkingSpace === "undefined") {
                    throw new Error(formatUnsupportedAeError("app.project.linearizeWorkingSpace", "13.2"));
                }
                app.project.linearizeWorkingSpace = !!params.linearizeWorkingSpace;
            }

            if (params.linearBlending !== undefined) {
                if (typeof app.project.linearBlending === "undefined") {
                    throw new Error(formatUnsupportedAeError("app.project.linearBlending", "13.0"));
                }
                app.project.linearBlending = !!params.linearBlending;
            }

            var actualWorkingSpace = (typeof app.project.workingSpace === "string") ? app.project.workingSpace : "";
            var actualWorkingGamma = (typeof app.project.workingGamma !== "undefined") ? app.project.workingGamma : null;
            var actualLinearize = (typeof app.project.linearizeWorkingSpace !== "undefined") ? !!app.project.linearizeWorkingSpace : null;
            var actualLinearBlend = (typeof app.project.linearBlending !== "undefined") ? !!app.project.linearBlending : null;

            var colorChecks = [];
            if (params.bitsPerChannel !== undefined) {
                colorChecks.push({ field: "bitsPerChannel", expected: Number(params.bitsPerChannel), actual: app.project.bitsPerChannel });
            }
            if (params.workingSpace !== undefined) {
                var expSpace = String(params.workingSpace).toLowerCase() === "none" ? "" : String(params.workingSpace);
                var normActualSpace = actualWorkingSpace.toLowerCase() === "none" ? "" : actualWorkingSpace;
                colorChecks.push({ field: "workingSpace", expected: expSpace, actual: normActualSpace });
            }
            if (params.workingGamma !== undefined) {
                colorChecks.push({ field: "workingGamma", expected: Number(params.workingGamma), actual: actualWorkingGamma, tolerance: 0.05 });
            }
            if (params.linearizeWorkingSpace !== undefined) {
                colorChecks.push({ field: "linearizeWorkingSpace", expected: !!params.linearizeWorkingSpace, actual: actualLinearize });
            }
            if (params.linearBlending !== undefined) {
                colorChecks.push({ field: "linearBlending", expected: !!params.linearBlending, actual: actualLinearBlend });
            }

            return {
                updated: true,
                bitsPerChannel: app.project.bitsPerChannel,
                workingSpace: actualWorkingSpace,
                workingGamma: actualWorkingGamma,
                linearizeWorkingSpace: actualLinearize,
                linearBlending: actualLinearBlend,
                totalProfiles: totalProfiles,
                aeVersion: app.version,
                verified: buildVerificationBlock(colorChecks)
            };
        });
    }

    // 14. ae_audit_missing_assets
    function auditMissingAssets(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }

        var includeUsedIn = !(params && params.includeUsedIn === false);
        var missingFootage = [];

        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.items[i];
            if (item instanceof AVItem) {
                var isMissing = false;
                try {
                    isMissing = !!item.footageMissing;
                } catch (eMiss) {
                    isMissing = false;
                }

                if (isMissing) {
                    var missingPath = null;
                    try {
                        if (item.mainSource && (item.mainSource instanceof FileSource) && item.mainSource.missingFootagePath) {
                            missingPath = cleanPath(item.mainSource.missingFootagePath);
                        } else if (item.file && item.file.fsName) {
                            missingPath = cleanPath(item.file.fsName);
                        }
                    } catch (ePath) {}

                    var usedInList = [];
                    if (includeUsedIn) {
                        try {
                            var used = item.usedIn;
                            if (used && used.length) {
                                for (var u = 0; u < used.length; u++) {
                                    if (used[u]) {
                                        usedInList.push({
                                            compId: used[u].id,
                                            compName: used[u].name
                                        });
                                    }
                                }
                            }
                        } catch (eUsed) {}
                    }

                    missingFootage.push({
                        id: item.id,
                        name: item.name,
                        typeName: item.typeName || "Footage",
                        missingFootagePath: missingPath,
                        parentFolder: item.parentFolder ? item.parentFolder.name : null,
                        usedIn: usedInList
                    });
                }
            }
        }

        var fontsCheckSupported = false;
        var reason = null;
        var missingFonts = [];

        if (!aeVersionAtLeast(24, 0) || typeof app.fonts === "undefined" || app.fonts === null || typeof app.fonts.missingOrSubstitutedFonts === "undefined") {
            fontsCheckSupported = false;
            reason = formatUnsupportedAeError("app.fonts.missingOrSubstitutedFonts", "24.0");
        } else {
            fontsCheckSupported = true;
            var rawFonts = app.fonts.missingOrSubstitutedFonts;
            if (rawFonts && rawFonts.length) {
                for (var f = 0; f < rawFonts.length; f++) {
                    var fo = rawFonts[f];
                    if (!fo) continue;
                    var fontEntry = {
                        familyName: null,
                        styleName: null,
                        postScriptName: null,
                        fullName: null,
                        isSubstitute: false,
                        location: null,
                        technology: null
                    };
                    try { fontEntry.familyName = fo.familyName || null; } catch (e1) {}
                    try { fontEntry.styleName = fo.styleName || null; } catch (e2) {}
                    try { fontEntry.postScriptName = fo.postScriptName || null; } catch (e3) {}
                    try { fontEntry.fullName = fo.fullName || null; } catch (e4) {}
                    try { fontEntry.isSubstitute = !!fo.isSubstitute; } catch (e5) {}
                    try { fontEntry.location = fo.location ? cleanPath(fo.location) : null; } catch (e6) {}
                    try { fontEntry.technology = fo.technology ? String(fo.technology) : null; } catch (e7) {}
                    missingFonts.push(fontEntry);
                }
            }
        }

        return {
            aeVersion: app.version,
            missingFootageCount: missingFootage.length,
            missingFootage: missingFootage,
            fontsCheckSupported: fontsCheckSupported,
            reason: reason,
            missingFontsCount: missingFonts.length,
            missingFonts: missingFonts,
            hasIssues: (missingFootage.length > 0 || missingFonts.length > 0)
        };
    }

    // 15. ae_manage_project_item
    function manageProjectItem(params) {
        if (!app.project) {
            throw new Error("No active project found in After Effects.");
        }
        if (!params || !params.action) {
            throw new Error("action is required for ae_manage_project_item ('createFolder', 'move', 'rename', or 'setLabel').");
        }
        var action = String(params.action);
        if (action !== "createFolder" && action !== "move" && action !== "rename" && action !== "setLabel") {
            throw new Error("Invalid action: '" + action + "'. Expected 'createFolder', 'move', 'rename', or 'setLabel'.");
        }

        function resolveTargetFolder(p) {
            if (p.toRoot) {
                return app.project.rootFolder;
            }
            if (p.parentFolderId !== undefined && p.parentFolderId !== null) {
                var byId = findItem({ itemId: p.parentFolderId });
                if (!(byId instanceof FolderItem)) {
                    throw new Error("Item with ID " + p.parentFolderId + " is not a FolderItem.");
                }
                return byId;
            }
            if (p.parentFolderName !== undefined && p.parentFolderName !== null && String(p.parentFolderName) !== "") {
                var folderName = String(p.parentFolderName);
                var existing = findFolder(folderName, !!p.createParentIfMissing);
                if (!existing) {
                    throw new Error("Destination folder named '" + folderName + "' not found. Pass createParentIfMissing=true to create it.");
                }
                return existing;
            }
            return null;
        }

        return withUndo("AE Bridge: ae_manage_project_item", function () {
            if (action === "createFolder") {
                if (!params.name || String(params.name).length === 0) {
                    throw new Error("name is required when action is 'createFolder'.");
                }
                var initLabel = null;
                if (params.label !== undefined && params.label !== null) {
                    initLabel = Number(params.label);
                    if (isNaN(initLabel) || Math.floor(initLabel) !== initLabel || initLabel < 0 || initLabel > 16) {
                        throw new Error("label must be an integer between 0 and 16.");
                    }
                }
                var parentDest = resolveTargetFolder(params);
                var newFolder = app.project.items.addFolder(String(params.name));
                if (parentDest) {
                    newFolder.parentFolder = parentDest;
                }
                if (initLabel !== null) {
                    newFolder.label = initLabel;
                }
                return {
                    action: action,
                    id: newFolder.id,
                    name: newFolder.name,
                    type: "folder",
                    label: newFolder.label,
                    parentFolderId: newFolder.parentFolder ? newFolder.parentFolder.id : null,
                    parentFolderName: newFolder.parentFolder ? newFolder.parentFolder.name : null
                };
            }

            var item = findItem({ itemId: params.itemId, itemName: params.itemName });

            if (action === "move") {
                var destFolder = resolveTargetFolder(params);
                if (!destFolder) {
                    throw new Error("Destination folder is required for 'move' (provide parentFolderId, parentFolderName, or toRoot=true).");
                }
                if (item instanceof FolderItem && isDescendantFolder(destFolder, item)) {
                    throw new Error("Cannot move folder '" + item.name + "' into itself or one of its own subfolders.");
                }
                var prevParentName = item.parentFolder ? item.parentFolder.name : null;
                item.parentFolder = destFolder;
                return {
                    action: action,
                    id: item.id,
                    name: item.name,
                    type: getProjectItemType(item),
                    label: item.label,
                    previousParentFolderName: prevParentName,
                    parentFolderId: item.parentFolder ? item.parentFolder.id : null,
                    parentFolderName: item.parentFolder ? item.parentFolder.name : null
                };
            }

            if (action === "rename") {
                if (!params.name || String(params.name).length === 0) {
                    throw new Error("name is required when action is 'rename'.");
                }
                var previousName = item.name;
                item.name = String(params.name);
                return {
                    action: action,
                    id: item.id,
                    previousName: previousName,
                    name: item.name,
                    type: getProjectItemType(item),
                    label: item.label,
                    parentFolderId: item.parentFolder ? item.parentFolder.id : null,
                    parentFolderName: item.parentFolder ? item.parentFolder.name : null
                };
            }

            // action === "setLabel"
            if (params.label === undefined || params.label === null) {
                throw new Error("label (0..16) is required when action is 'setLabel'.");
            }
            var labelIdx = Number(params.label);
            if (isNaN(labelIdx) || Math.floor(labelIdx) !== labelIdx || labelIdx < 0 || labelIdx > 16) {
                throw new Error("label must be an integer between 0 and 16.");
            }
            var previousLabel = item.label;
            item.label = labelIdx;
            return {
                action: action,
                id: item.id,
                name: item.name,
                type: getProjectItemType(item),
                previousLabel: previousLabel,
                label: item.label,
                parentFolderId: item.parentFolder ? item.parentFolder.id : null,
                parentFolderName: item.parentFolder ? item.parentFolder.name : null
            };
        });
    }

    // 16. ae_close_project
    // Note: app.project.close() destroys the active project and clears the undo stack,
    // so it cannot be wrapped cleanly in app.beginUndoGroup/endUndoGroup.
    function closeProject(params) {
        var saveMode = (params && params.saveMode) ? String(params.saveMode) : "prompt";
        if (saveMode !== "save" && saveMode !== "dontSave" && saveMode !== "prompt") {
            throw new Error("Invalid saveMode: '" + saveMode + "'. Expected 'save', 'dontSave', or 'prompt'.");
        }

        if (!app.project) {
            return {
                closed: false,
                saveMode: saveMode,
                previousProject: null,
                message: "No active project is currently open."
            };
        }

        var prevName = app.project.file ? app.project.file.name : "Untitled";
        var prevPath = app.project.file ? cleanPath(app.project.file.fsName) : null;
        var wasDirty = !!app.project.dirty;

        var closeOption = CloseOptions.PROMPT_TO_SAVE_CHANGES;
        if (saveMode === "save") {
            if (params && params.savePath) {
                var targetFile = new File(cleanPath(params.savePath));
                if (targetFile.parent && !targetFile.parent.exists) {
                    targetFile.parent.create();
                }
                app.project.save(targetFile);
                prevName = app.project.file ? app.project.file.name : targetFile.name;
                prevPath = app.project.file ? cleanPath(app.project.file.fsName) : cleanPath(targetFile.fsName);
            } else if (!app.project.file && wasDirty) {
                throw new Error("Current project is untitled and has unsaved changes. Provide savePath, save with ae_save_project first, or use saveMode='dontSave' with confirm=true.");
            }
            closeOption = CloseOptions.SAVE_CHANGES;
        } else if (saveMode === "dontSave") {
            closeOption = CloseOptions.DO_NOT_SAVE_CHANGES;
        }

        var closed = app.project.close(closeOption);

        return {
            closed: !!closed,
            saveMode: saveMode,
            previousProject: {
                name: prevName,
                path: prevPath,
                wasDirty: wasDirty
            }
        };
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_save_project = saveProject;
    h.saveProject = saveProject;
    h.ae_open_project = openProject;
    h.openProject = openProject;
    h.ae_new_project = newProject;
    h.newProject = newProject;
    h.ae_project_status = projectStatus;
    h.projectStatus = projectStatus;
    h.ae_organize_project = organizeProject;
    h.organizeProject = organizeProject;
    h.ae_reduce_project = reduceProject;
    h.reduceProject = reduceProject;
    h.ae_reload_tools = reloadTools;
    h.reloadTools = reloadTools;
    h.ae_checkpoint = createCheckpoint;
    h.createCheckpoint = createCheckpoint;
    h.ae_list_checkpoints = listCheckpoints;
    h.listCheckpoints = listCheckpoints;
    h.ae_restore_checkpoint = restoreCheckpoint;
    h.restoreCheckpoint = restoreCheckpoint;
    h.ae_cleanup_project = cleanupProject;
    h.cleanupProject = cleanupProject;
    h.ae_get_project_color_settings = getProjectColorSettings;
    h.getProjectColorSettings = getProjectColorSettings;
    h.ae_set_project_color_settings = setProjectColorSettings;
    h.setProjectColorSettings = setProjectColorSettings;
    h.ae_audit_missing_assets = auditMissingAssets;
    h.auditMissingAssets = auditMissingAssets;
    h.ae_manage_project_item = manageProjectItem;
    h.manageProjectItem = manageProjectItem;
    h.ae_close_project = closeProject;
    h.closeProject = closeProject;
})();
