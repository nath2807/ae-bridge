// Audio editing, ducking, marker syncing, and amplitude tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading audio.jsx");
    }

    function isArrayValue(val) {
        return val !== null && val !== undefined && Object.prototype.toString.call(val) === "[object Array]";
    }

    function safeString(val, fallback) {
        if (val === undefined || val === null) return fallback;
        return String(val);
    }

    function safeNumber(val, fallback) {
        if (val === undefined || val === null) return fallback;
        var n = Number(val);
        return (isNaN(n) || !isFinite(n)) ? fallback : n;
    }

    function getAudioLevelsProp(layer) {
        if (typeof layer.hasAudio !== "undefined" && layer.hasAudio === false) {
            throw new Error("Layer '" + layer.name + "' has no audio stream (hasAudio=false).");
        }
        var audioGroup = layer.property("ADBE Audio Group");
        if (!audioGroup) {
            throw new Error("Layer '" + layer.name + "' has no audio stream or Audio Group.");
        }
        var levels = audioGroup.property("ADBE Audio Levels");
        if (!levels) {
            throw new Error("Could not access ADBE Audio Levels on layer '" + layer.name + "'.");
        }
        return levels;
    }

    function tryGetAudioLevelsProp(layer) {
        try {
            var audioGroup = layer.property("ADBE Audio Group");
            if (!audioGroup) return null;
            return audioGroup.property("ADBE Audio Levels") || null;
        } catch (e) {
            return null;
        }
    }

    function readLayerAudioFlags(layer) {
        var hasAudio = false;
        var audioEnabled = false;
        var audioActive = false;
        try {
            if (typeof layer.hasAudio !== "undefined") {
                hasAudio = !!layer.hasAudio;
            }
        } catch (e) {}
        try {
            if (typeof layer.audioEnabled !== "undefined") {
                audioEnabled = !!layer.audioEnabled;
            }
        } catch (e) {}
        try {
            if (typeof layer.audioActive !== "undefined") {
                audioActive = !!layer.audioActive;
            }
        } catch (e) {}
        return {
            hasAudio: hasAudio,
            audioEnabled: audioEnabled,
            audioActive: audioActive
        };
    }

    function parseLevelDbPair(raw) {
        if (typeof raw === "number") {
            if (isNaN(raw) || !isFinite(raw)) {
                throw new Error("levelDb must be a finite number or a stereo [leftDb, rightDb] pair.");
            }
            return [raw, raw];
        }
        if (isArrayValue(raw)) {
            if (raw.length !== 2) {
                throw new Error("Stereo levelDb must be a 2-element array [leftDb, rightDb].");
            }
            var left = Number(raw[0]);
            var right = Number(raw[1]);
            if (typeof raw[0] !== "number" || typeof raw[1] !== "number" || isNaN(left) || !isFinite(left) || isNaN(right) || !isFinite(right)) {
                throw new Error("Stereo levelDb values must be finite numbers [leftDb, rightDb].");
            }
            return [left, right];
        }
        throw new Error("levelDb must be a finite number or a stereo [leftDb, rightDb] pair.");
    }

    function readAudioLevelPair(levelsProp, evalTime) {
        if (!levelsProp) return null;
        var val = null;
        try {
            if (evalTime !== undefined && evalTime !== null && typeof levelsProp.valueAtTime === "function") {
                val = levelsProp.valueAtTime(Number(evalTime), false);
            } else {
                val = levelsProp.value;
            }
        } catch (e) {
            try {
                val = levelsProp.value;
            } catch (e2) {
                return null;
            }
        }
        if (isArrayValue(val) && val.length >= 2) {
            return [Number(val[0]), Number(val[1])];
        }
        if (typeof val === "number" && !isNaN(val) && isFinite(val)) {
            return [val, val];
        }
        return null;
    }

    function getMarkerProperty(comp, layerRef) {
        if (layerRef) {
            var layer = findLayer(comp, layerRef);
            var mp = null;
            try { mp = layer.marker; } catch (e) {}
            if (!mp) {
                try { mp = layer.markerProperty; } catch (e) {}
            }
            if (!mp && typeof layer.property === "function") {
                try { mp = layer.property("ADBE Marker"); } catch (e) {}
            }
            if (!mp) {
                throw new Error("Could not access Marker property on layer '" + layer.name + "'.");
            }
            return {
                prop: mp,
                compId: comp.id,
                compName: comp.name,
                targetType: "layer",
                targetName: layer.name,
                layerIndex: layer.index,
                layerName: layer.name
            };
        }

        var cmp = null;
        try { cmp = comp.markerProperty; } catch (e) {}
        if (!cmp) {
            throw new Error("Could not access composition markerProperty on comp '" + comp.name + "' (requires AE CC 2017 / 14.0+).");
        }
        return {
            prop: cmp,
            compId: comp.id,
            compName: comp.name,
            targetType: "comp",
            targetName: comp.name,
            layerIndex: null,
            layerName: null
        };
    }

    function readMarkerParameters(mv) {
        var out = {};
        if (!mv || typeof mv.getParameters !== "function") {
            return out;
        }
        try {
            var raw = mv.getParameters();
            if (raw && typeof raw === "object") {
                for (var key in raw) {
                    if (raw.hasOwnProperty(key)) {
                        out[String(key)] = (raw[key] !== undefined && raw[key] !== null) ? String(raw[key]) : "";
                    }
                }
            }
        } catch (e) {}
        return out;
    }

    function serializeMarker(index, time, mv) {
        var comment = "";
        var duration = 0;
        var chapter = "";
        var url = "";
        var frameTarget = "";
        var cuePointName = "";
        var parameters = {};

        if (mv) {
            try { comment = safeString(mv.comment, ""); } catch (e) {}
            try { duration = safeNumber(mv.duration, 0); } catch (e) {}
            try { chapter = safeString(mv.chapter, ""); } catch (e) {}
            try { url = safeString(mv.url, ""); } catch (e) {}
            try { frameTarget = safeString(mv.frameTarget, ""); } catch (e) {}
            try { cuePointName = safeString(mv.cuePointName, ""); } catch (e) {}
            parameters = readMarkerParameters(mv);
        }

        return {
            index: index,
            time: time,
            duration: duration,
            comment: comment,
            chapter: chapter,
            url: url,
            frameTarget: frameTarget,
            cuePointName: cuePointName,
            parameters: parameters
        };
    }

    function easeAudioKeys(prop, inf) {
        if (!prop || prop.numKeys < 2) return;
        var influence = inf !== undefined ? Number(inf) : 75;
        influence = Math.max(0.1, Math.min(100, influence));

        for (var k = 1; k <= prop.numKeys; k++) {
            var inEases = [new KeyframeEase(0, influence), new KeyframeEase(0, influence)];
            var outEases = [new KeyframeEase(0, influence), new KeyframeEase(0, influence)];
            try {
                prop.setTemporalEaseAtKey(k, inEases, outEases);
            } catch (e) {}
        }
    }

    function setAudioLevel(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_set_audio_level.");
        }
        var hasLevelDb = params.levelDb !== undefined && params.levelDb !== null;
        var hasDb = params.db !== undefined && params.db !== null;
        if (hasLevelDb && hasDb) {
            throw new Error("Provide either 'levelDb' or legacy 'db', not both.");
        }
        var hasLevel = hasLevelDb || hasDb;
        var hasEnabled = params.enabled !== undefined && params.enabled !== null;
        if (!hasLevel && !hasEnabled) {
            throw new Error("At least one of 'levelDb' (or 'db') or 'enabled' is required for ae_set_audio_level.");
        }
        var levelPair = hasLevel ? parseLevelDbPair(hasLevelDb ? params.levelDb : params.db) : null;
        if (hasEnabled && typeof params.enabled !== "boolean") {
            throw new Error("enabled must be a boolean.");
        }

        return withUndo("AE Bridge: ae_set_audio_level", function () {
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            if (hasLevel) {
                var levels = getAudioLevelsProp(layer);
                if (levels.numKeys && levels.numKeys > 0) {
                    var t = (typeof comp.time === "number" && !isNaN(comp.time)) ? comp.time : 0;
                    levels.setValueAtTime(t, levelPair);
                } else {
                    levels.setValue(levelPair);
                }
            }

            if (hasEnabled) {
                if (typeof layer.hasAudio !== "undefined" && layer.hasAudio === false) {
                    throw new Error("Layer '" + layer.name + "' has no audio stream (hasAudio=false); cannot set audioEnabled.");
                }
                layer.audioEnabled = params.enabled;
            }

            var flags = readLayerAudioFlags(layer);
            var levelsProp = tryGetAudioLevelsProp(layer);
            var currentLevelDb = readAudioLevelPair(levelsProp, null);
            if (!currentLevelDb && levelPair) {
                currentLevelDb = [levelPair[0], levelPair[1]];
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                hasAudio: flags.hasAudio,
                audioEnabled: flags.audioEnabled,
                audioActive: flags.audioActive,
                levelDb: currentLevelDb,
                audioLevelDb: currentLevelDb
                    ? (currentLevelDb[0] === currentLevelDb[1] ? currentLevelDb[0] : currentLevelDb)
                    : null
            };
        });
    }

    function getAudioLevels(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_get_audio_levels.");
        }
        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var flags = readLayerAudioFlags(layer);
        var hasExplicitTime = params.time !== undefined && params.time !== null;
        var evalTime = hasExplicitTime
            ? Number(params.time)
            : ((typeof comp.time === "number" && !isNaN(comp.time)) ? comp.time : null);

        if (hasExplicitTime && (isNaN(evalTime) || !isFinite(evalTime) || evalTime < 0)) {
            throw new Error("time must be a non-negative finite number.");
        }

        var levelsProp = (flags.hasAudio || typeof layer.hasAudio === "undefined")
            ? tryGetAudioLevelsProp(layer)
            : null;

        var levelDb = readAudioLevelPair(levelsProp, hasExplicitTime ? evalTime : null);
        var keyframes = [];
        var exprEnabled = false;
        var exprText = "";

        if (levelsProp) {
            var numKeys = levelsProp.numKeys || 0;
            for (var k = 1; k <= numKeys; k++) {
                var kTime = levelsProp.keyTime(k);
                var kVal = levelsProp.keyValue(k);
                var kPair = null;
                if (isArrayValue(kVal) && kVal.length >= 2) {
                    kPair = [Number(kVal[0]), Number(kVal[1])];
                } else if (typeof kVal === "number" && !isNaN(kVal) && isFinite(kVal)) {
                    kPair = [kVal, kVal];
                }
                keyframes.push({
                    index: k,
                    time: kTime,
                    levelDb: kPair
                });
            }
            try {
                if (levelsProp.canSetExpression) {
                    exprEnabled = !!levelsProp.expressionEnabled;
                    exprText = levelsProp.expression ? String(levelsProp.expression) : "";
                }
            } catch (e) {}
        }

        return {
            compId: comp.id,
            compName: comp.name,
            layerIndex: layer.index,
            layerName: layer.name,
            hasAudio: flags.hasAudio,
            audioEnabled: flags.audioEnabled,
            audioActive: flags.audioActive,
            time: evalTime,
            levelDb: levelDb,
            numKeys: keyframes.length,
            keyframes: keyframes,
            expressionEnabled: exprEnabled,
            expression: exprText
        };
    }

    function fadeAudio(params) {
        return withUndo("Fade Audio", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for fadeAudio.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var levels = getAudioLevelsProp(layer);

            var currentVal = [0, 0];
            try {
                if (levels.value instanceof Array && levels.value.length >= 2) {
                    currentVal = [levels.value[0], levels.value[1]];
                }
            } catch (e) {}

            var minDb = -48;
            var fadesApplied = [];

            if (params.fadeIn !== undefined && Number(params.fadeIn) > 0) {
                var fIn = Number(params.fadeIn);
                var t0 = layer.inPoint;
                var t1 = t0 + fIn;

                levels.setValueAtTime(t0, [minDb, minDb]);
                levels.setValueAtTime(t1, currentVal);
                fadesApplied.push("fadeIn (" + fIn + "s)");
            }

            if (params.fadeOut !== undefined && Number(params.fadeOut) > 0) {
                var fOut = Number(params.fadeOut);
                var tEnd = layer.outPoint;
                var tStart = tEnd - fOut;

                levels.setValueAtTime(tStart, currentVal);
                levels.setValueAtTime(tEnd, [minDb, minDb]);
                fadesApplied.push("fadeOut (" + fOut + "s)");
            }

            easeAudioKeys(levels, 75);

            return {
                layerName: layer.name,
                fades: fadesApplied,
                numKeys: levels.numKeys
            };
        });
    }

    function duckAudio(params) {
        return withUndo("Duck Audio", function () {
            if (!params || !params.musicLayer || !params.voiceLayer) {
                throw new Error("musicLayer and voiceLayer references are both required for duckAudio.");
            }
            var comp = findComp(params.compRef);
            var music = findLayer(comp, params.musicLayer);
            var voice = findLayer(comp, params.voiceLayer);
            var levels = getAudioLevelsProp(music);

            var duckDb = params.duckDb !== undefined ? Number(params.duckDb) : -12;
            var rampTime = 0.3;

            var vIn = voice.inPoint;
            var vOut = voice.outPoint;

            var t1 = Math.max(0, vIn - rampTime);
            var t2 = vIn + 0.1;
            var t3 = Math.max(t2, vOut - 0.1);
            var t4 = vOut + rampTime;

            var normalLevel = [0, 0];
            var duckedLevel = [duckDb, duckDb];

            levels.setValueAtTime(t1, normalLevel);
            levels.setValueAtTime(t2, duckedLevel);
            levels.setValueAtTime(t3, duckedLevel);
            levels.setValueAtTime(t4, normalLevel);

            easeAudioKeys(levels, 80);

            return {
                musicLayer: music.name,
                voiceLayer: voice.name,
                duckDb: duckDb,
                duckRange: [vIn, vOut]
            };
        });
    }

    function audioToKeyframes(params) {
        return withUndo("Convert Audio to Keyframes", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for audioToKeyframes.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            // Deselect all layers
            for (var i = 1; i <= comp.numLayers; i++) {
                comp.layer(i).selected = false;
            }
            layer.selected = true;

            var prevNumLayers = comp.numLayers;
            var cmdId = app.findMenuCommandId("Convert Audio to Keyframes");
            if (!cmdId) {
                throw new Error("Menu command 'Convert Audio to Keyframes' could not be resolved.");
            }

            app.executeCommand(cmdId);

            var createdLayer = null;
            if (comp.numLayers > prevNumLayers) {
                createdLayer = comp.layer(1); // AE places newly generated Audio Amplitude layer at index 1
            }

            return {
                sourceLayer: layer.name,
                createdLayer: createdLayer ? createdLayer.name : "Audio Amplitude",
                layerIndex: createdLayer ? createdLayer.index : 1
            };
        });
    }

    function addMarkers(params) {
        if (!params || !isArrayValue(params.markers) || params.markers.length === 0) {
            throw new Error("markers array is required for ae_add_markers.");
        }

        // Pre-validate every marker entry before mutating After Effects state
        for (var v = 0; v < params.markers.length; v++) {
            var vDef = params.markers[v];
            if (!vDef || typeof vDef !== "object") {
                throw new Error("Marker entry at index " + v + " must be an object.");
            }
            var vTime = Number(vDef.time);
            if (vDef.time === undefined || vDef.time === null || isNaN(vTime) || !isFinite(vTime) || vTime < 0) {
                throw new Error("Marker entry at index " + v + " requires a non-negative finite time.");
            }
            if (vDef.duration !== undefined && vDef.duration !== null) {
                var vDur = Number(vDef.duration);
                if (isNaN(vDur) || !isFinite(vDur) || vDur < 0) {
                    throw new Error("Marker entry at index " + v + " has invalid duration.");
                }
            }
            if (vDef.params !== undefined && vDef.params !== null && (typeof vDef.params !== "object" || isArrayValue(vDef.params))) {
                throw new Error("Marker entry at index " + v + " params must be a key-value object.");
            }
        }

        return withUndo("AE Bridge: ae_add_markers", function () {
            var comp = findComp(params.compRef);
            var target = getMarkerProperty(comp, params.layerRef);
            var targetProp = target.prop;

            // Pass 1: Build and validate all MarkerValue instances before mutating timeline
            var prepared = [];
            for (var i = 0; i < params.markers.length; i++) {
                var mDef = params.markers[i];
                var mTime = Number(mDef.time);
                var comment = (mDef.comment !== undefined && mDef.comment !== null) ? String(mDef.comment) : "";
                var mv = new MarkerValue(comment);

                if (mDef.duration !== undefined && mDef.duration !== null && Number(mDef.duration) > 0) {
                    mv.duration = Number(mDef.duration);
                }
                if (mDef.chapter !== undefined && mDef.chapter !== null) {
                    mv.chapter = String(mDef.chapter);
                }
                if (mDef.url !== undefined && mDef.url !== null) {
                    mv.url = String(mDef.url);
                }
                if (mDef.frameTarget !== undefined && mDef.frameTarget !== null) {
                    mv.frameTarget = String(mDef.frameTarget);
                }
                if (mDef.cuePointName !== undefined && mDef.cuePointName !== null) {
                    mv.cuePointName = String(mDef.cuePointName);
                }

                var normalizedParams = {};
                var hasParams = mDef.params !== undefined && mDef.params !== null;
                if (hasParams) {
                    for (var pk in mDef.params) {
                        if (mDef.params.hasOwnProperty(pk)) {
                            normalizedParams[String(pk)] = String(mDef.params[pk]);
                        }
                    }
                    if (typeof mv.setParameters === "function") {
                        mv.setParameters(normalizedParams);
                    } else {
                        throw new Error("MarkerValue.setParameters is not supported in this After Effects version.");
                    }
                }

                prepared.push({
                    time: mTime,
                    mv: mv,
                    summary: {
                        time: mTime,
                        duration: safeNumber(mv.duration, 0),
                        comment: comment,
                        chapter: safeString(mv.chapter, ""),
                        url: safeString(mv.url, ""),
                        frameTarget: safeString(mv.frameTarget, ""),
                        cuePointName: safeString(mv.cuePointName, ""),
                        parameters: hasParams ? normalizedParams : readMarkerParameters(mv)
                    }
                });
            }

            // Pass 2: Apply all validated markers to targetProp
            var added = [];
            for (var p = 0; p < prepared.length; p++) {
                targetProp.setValueAtTime(prepared[p].time, prepared[p].mv);
                added.push(prepared[p].summary);
            }

            return {
                compId: target.compId,
                compName: target.compName,
                targetType: target.targetType,
                target: target.targetName,
                layerIndex: target.layerIndex,
                layerName: target.layerName,
                count: added.length,
                markers: added
            };
        });
    }

    function listMarkers(params) {
        params = params || {};
        var comp = findComp(params.compRef);
        var target = getMarkerProperty(comp, params.layerRef);
        var mp = target.prop;
        var markers = [];
        var numKeys = mp.numKeys || 0;

        for (var k = 1; k <= numKeys; k++) {
            var mTime = mp.keyTime(k);
            var mv = mp.keyValue(k);
            markers.push(serializeMarker(k, mTime, mv));
        }

        return {
            compId: target.compId,
            compName: target.compName,
            targetType: target.targetType,
            target: target.targetName,
            layerIndex: target.layerIndex,
            layerName: target.layerName,
            count: markers.length,
            markers: markers
        };
    }

    function removeMarkers(params) {
        if (!params || params.confirm !== true) {
            throw new Error("Destructive action blocked for 'ae_remove_markers': pass confirm=true to proceed.");
        }

        var useAll = params.all === true;
        var hasIndices = params.indices !== undefined && params.indices !== null;
        var hasStart = params.startTime !== undefined && params.startTime !== null;
        var hasEnd = params.endTime !== undefined && params.endTime !== null;
        var useRange = hasStart || hasEnd;

        var modeCount = (useAll ? 1 : 0) + (hasIndices ? 1 : 0) + (useRange ? 1 : 0);
        if (modeCount === 0) {
            throw new Error("Specify a removal selector for ae_remove_markers: all=true, indices, or startTime/endTime.");
        }
        if (modeCount > 1) {
            throw new Error("Specify only one removal selector for ae_remove_markers: all=true, indices, or startTime/endTime.");
        }

        var startTime = hasStart ? Number(params.startTime) : -Infinity;
        var endTime = hasEnd ? Number(params.endTime) : Infinity;
        if (hasStart && (isNaN(startTime) || !isFinite(startTime) || startTime < 0)) {
            throw new Error("startTime must be a non-negative finite number.");
        }
        if (hasEnd && (isNaN(endTime) || !isFinite(endTime) || endTime < 0)) {
            throw new Error("endTime must be a non-negative finite number.");
        }
        if (hasStart && hasEnd && endTime < startTime) {
            throw new Error("Invalid time range: endTime (" + endTime + ") must be >= startTime (" + startTime + ").");
        }

        if (hasIndices) {
            if (!isArrayValue(params.indices) || params.indices.length === 0) {
                throw new Error("indices must be a non-empty array of 1-based integers.");
            }
        }

        return withUndo("AE Bridge: ae_remove_markers", function () {
            var comp = findComp(params.compRef);
            var target = getMarkerProperty(comp, params.layerRef);
            var mp = target.prop;
            var numKeys = mp.numKeys || 0;
            var toRemove = [];

            if (useAll) {
                for (var a = numKeys; a >= 1; a--) {
                    toRemove.push(a);
                }
            } else if (hasIndices) {
                if (numKeys === 0) {
                    throw new Error("No markers exist on " + target.targetType + " '" + target.targetName + "' to remove by index.");
                }
                var seen = {};
                for (var i = 0; i < params.indices.length; i++) {
                    var idx = Number(params.indices[i]);
                    if (isNaN(idx) || !isFinite(idx) || Math.floor(idx) !== idx || idx < 1 || idx > numKeys) {
                        throw new Error("Marker index " + params.indices[i] + " is out of range (1-" + numKeys + ").");
                    }
                    if (!seen[idx]) {
                        seen[idx] = true;
                        toRemove.push(idx);
                    }
                }
                // Remove strictly in descending order so earlier 1-based indices do not shift
                toRemove.sort(function (x, y) { return y - x; });
            } else if (useRange) {
                for (var r = numKeys; r >= 1; r--) {
                    var rt = mp.keyTime(r);
                    if (rt >= startTime && rt <= endTime) {
                        toRemove.push(r);
                    }
                }
            }

            var removed = [];
            for (var j = 0; j < toRemove.length; j++) {
                var kIdx = toRemove[j];
                var kTime = mp.keyTime(kIdx);
                var mv = mp.keyValue(kIdx);
                removed.push({
                    index: kIdx,
                    time: kTime,
                    comment: (mv && mv.comment !== undefined && mv.comment !== null) ? String(mv.comment) : ""
                });
                mp.removeKey(kIdx);
            }

            removed.reverse();

            return {
                compId: target.compId,
                compName: target.compName,
                targetType: target.targetType,
                target: target.targetName,
                layerIndex: target.layerIndex,
                layerName: target.layerName,
                removedCount: removed.length,
                remainingCount: mp.numKeys || 0,
                removed: removed
            };
        });
    }

    function cutToMarkers(params) {
        return withUndo("Cut Layers to Markers", function () {
            if (!params || !isArrayValue(params.layerRefs) || params.layerRefs.length === 0) {
                throw new Error("layerRefs array is required for cutToMarkers.");
            }
            var comp = findComp(params.compRef);
            var mp = comp.markerProperty;
            if (!mp || mp.numKeys === 0) {
                throw new Error("Composition '" + comp.name + "' has no markers. Add beat or timeline markers first using ae_add_markers.");
            }

            // Collect and sort marker times
            var markerTimes = [];
            for (var k = 1; k <= mp.numKeys; k++) {
                markerTimes.push(mp.keyTime(k));
            }
            markerTimes.sort(function (a, b) { return a - b; });

            var synced = [];
            var numClips = params.layerRefs.length;

            for (var i = 0; i < numClips; i++) {
                var layer = findLayer(comp, params.layerRefs[i]);
                var cutIn = (i < markerTimes.length) ? markerTimes[i] : (synced.length > 0 ? synced[synced.length - 1].outPoint : 0);
                var cutOut = (i + 1 < markerTimes.length) ? markerTimes[i + 1] : (cutIn + 3.0);

                var clipLen = cutOut - cutIn;
                layer.startTime = cutIn;
                layer.inPoint = cutIn;
                layer.outPoint = cutOut;

                synced.push({
                    index: layer.index,
                    name: layer.name,
                    inPoint: cutIn,
                    outPoint: cutOut,
                    duration: clipLen
                });
            }

            return {
                compName: comp.name,
                markerCount: markerTimes.length,
                syncedLayersCount: synced.length,
                layers: synced
            };
        });
    }

    // 10. ae_detect_comp_impact_cues (read-only helper for auto SFX spotting)
    function detectCompImpactCues(params) {
        params = params || {};
        var comp = findComp(params.compRef);
        var cues = [];
        var maxCues = (params.maxCues && Number(params.maxCues) > 0) ? Math.min(40, Number(params.maxCues)) : 20;

        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            if (!l || !l.enabled) continue;
            if (l instanceof CameraLayer || l instanceof LightLayer) continue;
            if (l.nullLayer || l.adjustmentLayer) continue;
            var lName = l.name || ("Layer " + i);
            if (lName.indexOf("FINISH") === 0 || lName.indexOf("BG") === 0 || lName.indexOf("SFX_") === 0 || lName.indexOf("Cinema_Bar") === 0 || lName.indexOf("Floor") === 0) {
                continue;
            }

            var hasAnim = false;
            var landingTime = null;
            var startAnimTime = null;
            try {
                var pos = l.transform && l.transform.position;
                var scl = l.transform && l.transform.scale;
                if (pos && pos.numKeys >= 2) {
                    hasAnim = true;
                    startAnimTime = pos.keyTime(1);
                    landingTime = pos.keyTime(2);
                } else if (scl && scl.numKeys >= 2) {
                    hasAnim = true;
                    startAnimTime = scl.keyTime(1);
                    landingTime = scl.keyTime(2);
                }
            } catch (eAnim) {}

            if (hasAnim && landingTime !== null) {
                cues.push({
                    time: landingTime,
                    startTime: startAnimTime !== null ? startAnimTime : l.inPoint,
                    layerName: lName,
                    layerIndex: l.index,
                    suggestedType: (l instanceof TextLayer) ? "hit" : "whoosh"
                });
            } else if (l.inPoint > 0.05 && l.inPoint < comp.duration) {
                cues.push({
                    time: l.inPoint,
                    startTime: l.inPoint,
                    layerName: lName,
                    layerIndex: l.index,
                    suggestedType: "whoosh"
                });
            }
        }

        cues.sort(function (a, b) { return a.time - b.time; });
        if (cues.length > maxCues) {
            cues = cues.slice(0, maxCues);
        }

        return {
            compId: comp.id,
            compName: comp.name,
            duration: comp.duration,
            cueCount: cues.length,
            cues: cues
        };
    }

    // 11. ae_spot_sfx_layers (imports synthesized WAVs into an SFX bin and spots them onto the comp)
    function spotSfxLayers(params) {
        return withUndo("AE Bridge: ae_spot_sfx", function () {
            if (!params || !params.items || !(params.items instanceof Array) || params.items.length === 0) {
                throw new Error("items array is required for ae_spot_sfx_layers.");
            }
            var comp = findComp(params.compRef);
            var sfxFolder = null;
            for (var f = 1; f <= app.project.numItems; f++) {
                var it = app.project.items[f];
                if (it instanceof FolderItem && it.name === "SFX") {
                    sfxFolder = it;
                    break;
                }
            }
            if (!sfxFolder) {
                sfxFolder = app.project.items.addFolder("SFX");
            }

            var importedCache = {};
            var placed = [];

            for (var i = 0; i < params.items.length; i++) {
                var spec = params.items[i];
                if (!spec || !spec.filePath) continue;
                var fPath = cleanPath(spec.filePath);
                var footage = importedCache[fPath] || null;
                if (!footage) {
                    var fileObj = new File(fPath);
                    if (!fileObj.exists) {
                        throw new Error("SFX WAV file not found: " + fPath);
                    }
                    var io = new ImportOptions(fileObj);
                    footage = app.project.importFile(io);
                    try { footage.parentFolder = sfxFolder; } catch (eFld) {}
                    importedCache[fPath] = footage;
                }

                var audioLayer = comp.layers.add(footage);
                var cueTime = Number(spec.startTime !== undefined ? spec.startTime : spec.time) || 0;
                if (cueTime < 0) cueTime = 0;
                audioLayer.startTime = cueTime;
                audioLayer.name = spec.name ? String(spec.name) : ("SFX_" + (spec.type || "cue") + "_" + (i + 1));

                var levelDb = (spec.levelDb !== undefined && !isNaN(Number(spec.levelDb))) ? Number(spec.levelDb) : -6;
                try {
                    var audioLevels = audioLayer.property("ADBE Audio Group").property("ADBE Audio Levels");
                    if (audioLevels) {
                        audioLevels.setValue([levelDb, levelDb]);
                    }
                } catch (eLvl) {}

                placed.push({
                    layerIndex: audioLayer.index,
                    layerName: audioLayer.name,
                    type: spec.type || "sfx",
                    startTime: audioLayer.startTime,
                    levelDb: levelDb,
                    filePath: fPath
                });
            }

            return {
                compId: comp.id,
                compName: comp.name,
                placedCount: placed.length,
                layers: placed
            };
        });
    }

    var AUDIO_EFFECT_MATCH_MAP = {
        parametriceq: "ADBE Param EQ",
        reverb: "ADBE Aud Reverb",
        highlowpass: "ADBE High-Low Pass",
        delay: "ADBE Aud Delay",
        basstreble: "ADBE Aud BT",
        flangechorus: "ADBE Aud_Flange",
        stereomixer: "ADBE Aud Stereo Mixer",
        tone: "ADBE Aud Tone"
    };

    var AUDIO_FX_PRESETS = {
        voicebroadcast: {
            effect: "parametriceq",
            props: { "Band 1 Enable": 1, "Band 1 Frequency": 100, "Band 1 Gain": -6, "Band 2 Enable": 1, "Band 2 Frequency": 3200, "Band 2 Gain": 3.5 }
        },
        cinematicroom: {
            effect: "reverb",
            props: { "Reverb Time": 1400, "Diffusion": 65, "Decay": 0.45, "Brightness": 0.55, "Dry Out": 82, "Wet Out": 24 }
        },
        underwatermuffle: {
            effect: "highlowpass",
            props: { "Filter Options": 2, "Cutoff Frequency": 420, "Dry Out": 0, "Wet Out": 100 }
        },
        telephoneradio: {
            effect: "highlowpass",
            props: { "Filter Options": 1, "Cutoff Frequency": 700, "Dry Out": 10, "Wet Out": 90 }
        },
        subboost: {
            effect: "basstreble",
            props: { "Bass": 28, "Treble": -4 }
        },
        wideecho: {
            effect: "delay",
            props: { "Delay Time": 260, "Feedback": 35, "Dry Out": 80, "Wet Out": 30 }
        }
    };

    function addAudioEffect(params) {
        return withUndo("AE Bridge: ae_add_audio_effect", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_add_audio_effect.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var fxParade = layer.property("ADBE Effect Parade");
            if (!fxParade) {
                throw new Error("Layer '" + layer.name + "' does not support effects.");
            }

            var presetKey = params.preset ? String(params.preset).toLowerCase().replace(/[\s_-]/g, "") : "none";
            var presetSpec = (presetKey !== "none" && AUDIO_FX_PRESETS.hasOwnProperty(presetKey)) ? AUDIO_FX_PRESETS[presetKey] : null;
            var effectKey = params.effect
                ? String(params.effect).toLowerCase().replace(/[\s_-]/g, "")
                : (presetSpec ? presetSpec.effect : "parametriceq");

            var matchName = AUDIO_EFFECT_MATCH_MAP[effectKey];
            if (!matchName) {
                throw new Error("Unsupported audio effect: '" + effectKey + "'.");
            }
            if (!fxParade.canAddProperty(matchName)) {
                throw new Error("Audio effect '" + matchName + "' is not available on layer '" + layer.name + "'.");
            }

            var fx = fxParade.addProperty(matchName);
            if (params.name) fx.name = String(params.name);

            var mergedProps = {};
            var k;
            if (presetSpec && presetSpec.props) {
                for (k in presetSpec.props) {
                    if (presetSpec.props.hasOwnProperty(k)) mergedProps[k] = presetSpec.props[k];
                }
            }
            if (params.properties) {
                for (k in params.properties) {
                    if (params.properties.hasOwnProperty(k)) mergedProps[k] = params.properties[k];
                }
            }

            var appliedProps = {};
            for (k in mergedProps) {
                if (!mergedProps.hasOwnProperty(k)) continue;
                try {
                    var prop = fx.property(k);
                    if (prop) {
                        prop.setValue(mergedProps[k]);
                        appliedProps[k] = mergedProps[k];
                    }
                } catch (eAp) {}
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                effectKey: effectKey,
                matchName: matchName,
                effectName: fx.name,
                preset: presetSpec ? presetKey : "none",
                appliedProperties: appliedProps
            };
        });
    }

    // Register on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_set_audio_level = setAudioLevel;
    h.setAudioLevel = setAudioLevel;
    h.ae_get_audio_levels = getAudioLevels;
    h.getAudioLevels = getAudioLevels;
    h.ae_fade_audio = fadeAudio;
    h.fadeAudio = fadeAudio;
    h.ae_duck_audio = duckAudio;
    h.duckAudio = duckAudio;
    h.ae_audio_to_keyframes = audioToKeyframes;
    h.audioToKeyframes = audioToKeyframes;
    h.ae_add_markers = addMarkers;
    h.addMarkers = addMarkers;
    h.ae_list_markers = listMarkers;
    h.listMarkers = listMarkers;
    h.ae_remove_markers = removeMarkers;
    h.removeMarkers = removeMarkers;
    h.ae_cut_to_markers = cutToMarkers;
    h.cutToMarkers = cutToMarkers;
    h.ae_detect_comp_impact_cues = detectCompImpactCues;
    h.ae_spot_sfx_layers = spotSfxLayers;
    h.ae_add_audio_effect = addAudioEffect;
    h.addAudioEffect = addAudioEffect;
})();
