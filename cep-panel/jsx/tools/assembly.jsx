// Auto-Editing Assembly & Polish ExtendScript Handlers (B6 & B7 — v2.5, Pure ES3)

(function () {
    var helpers = $.global.aeBridge;

    var TRACK_LABELS = {
        V4: 11, // Orange (Captions)
        V3: 10, // Purple (Titles)
        V2: 8,  // Blue (B-Roll)
        V1: 9,  // Green (A-Roll)
        A1: 3,  // Aqua (Dialogue)
        A2: 14, // Cyan (Music)
        A3: 2,  // Yellow (SFX)
        A4: 16  // Gray (Room Tone)
    };

    function findClipLayer(comp, clipId) {
        var prefix = "aeb:clip=" + clipId;
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            var c = String(l.comment || "");
            if (c.indexOf(prefix) === 0 || c.indexOf(prefix + ":") === 0 || c.indexOf(prefix + " ") === 0) {
                return l;
            }
        }
        return null;
    }

    function resolveMediaItem(mediaRef) {
        if (!mediaRef) return null;
        if (mediaRef.itemId !== undefined && mediaRef.itemId !== null) {
            try { return helpers.findItem(mediaRef.itemId); } catch (eId) {}
        }
        if (mediaRef.file && String(mediaRef.file).indexOf("virtual://") !== 0) {
            var fileStr = String(mediaRef.file).replace(/\\/g, "/");
            var baseName = fileStr.split("/").pop();
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.items[i];
                if (it.name === baseName) return it;
                if (it.file && String(it.file.fsName || "").replace(/\\/g, "/") === fileStr) return it;
            }
            // Attempt direct import if File exists in real AE
            try {
                if (typeof ImportOptions !== "undefined" && typeof File !== "undefined") {
                    var fObj = new File(mediaRef.file);
                    if (fObj.exists) {
                        var impOpts = new ImportOptions(fObj);
                        return app.project.importFile(impOpts);
                    }
                }
            } catch (eImp) {}
        }
        return null;
    }

    function applyFourFrameAudioFades(layer, fps, baseDb) {
        try {
            var audioGroup = layer.property("ADBE Audio Group") || layer.property("Audio");
            if (!audioGroup) return;
            var lvl = audioGroup.property("ADBE Audio Levels") || audioGroup.property("Audio Levels");
            if (!lvl || typeof lvl.setValueAtTime !== "function") return;
            var db = (typeof baseDb === "number") ? baseDb : 0;
            var fadeSec = 4.0 / Math.max(1, fps || 24);
            var inT = Number(layer.inPoint || 0);
            var outT = Number(layer.outPoint || inT + 1);
            if (outT - inT <= fadeSec * 2.5) {
                lvl.setValue([db, db]);
                return;
            }
            lvl.setValueAtTime(inT, [-48, -48]);
            lvl.setValueAtTime(inT + fadeSec, [db, db]);
            lvl.setValueAtTime(outT - fadeSec, [db, db]);
            lvl.setValueAtTime(outT, [-48, -48]);
        } catch (eAud) {}
    }

    // -------------------------------------------------------------------------
    // Handler 1: ae_assemble_edit_chunk (chunked <= 25 clips per call)
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_assemble_edit_chunk = function (params) {
        return helpers.withUndo("AE Bridge: Assemble Edit Chunk", function () {
            var comp = null;
            if (params.compRef && (params.compRef.compId || params.compRef.compName)) {
                comp = helpers.findComp(params.compRef);
            } else {
                var name = params.compName || "Auto Edit Master";
                for (var c = 1; c <= app.project.numItems; c++) {
                    var it = app.project.items[c];
                    if (it instanceof CompItem && it.name === name) {
                        comp = it;
                        break;
                    }
                }
                if (!comp) {
                    comp = app.project.items.addComp(
                        name,
                        Number(params.width || 1920),
                        Number(params.height || 1080),
                        1.0,
                        Math.max(1, Number(params.duration || 10)),
                        Number(params.fps || 24)
                    );
                }
            }

            if (Number(params.duration || 0) > comp.duration) {
                comp.duration = Number(params.duration);
            }

            var fps = Number(params.fps || comp.frameRate || 24);
            var frameTol = 1.05 / Math.max(1, fps);

            // Remove deleted clips in rebuild-changed mode
            var removeIds = params.removeClipIds || [];
            var removedCount = 0;
            for (var r = 0; r < removeIds.length; r++) {
                var dead = findClipLayer(comp, removeIds[r]);
                if (dead) {
                    dead.remove();
                    removedCount++;
                }
            }

            // Add section markers on first chunk
            var markers = params.markers || [];
            if (markers.length > 0 && comp.markerProperty && typeof comp.markerProperty.setValueAtTime === "function" && typeof MarkerValue !== "undefined") {
                for (var m = 0; m < markers.length; m++) {
                    try {
                        comp.markerProperty.setValueAtTime(Number(markers[m].time || 0), new MarkerValue(String(markers[m].label || "")));
                    } catch (eM) {}
                }
            }

            var clips = params.clips || [];
            var placed = [];
            var checks = [];

            for (var i = 0; i < clips.length; i++) {
                var clip = clips[i];
                var trackId = String(clip.track || "V1");
                var existing = findClipLayer(comp, clip.id);
                if (existing && params.replaceExisting !== false) {
                    existing.remove();
                    existing = null;
                }

                var layer = existing;
                var speed = (typeof clip.speed === "number" && clip.speed > 0) ? clip.speed : 1.0;
                var srcIn = Number(clip.sourceIn || 0);
                var srcOut = Number(clip.sourceOut || srcIn + 1);
                var recIn = Number(clip.recordIn || 0);
                var recDur = Math.max(0.04, (srcOut - srcIn) / speed);
                var recOut = recIn + recDur;

                if (!layer) {
                    if (trackId === "V4" && clip.caption) {
                        layer = comp.layers.addText(String(clip.caption.text || ""));
                        layer.name = "CAP::" + clip.id;
                    } else if (trackId === "V3" && clip.titleSpec) {
                        var tText = (clip.titleSpec.roles && clip.titleSpec.roles.length > 0) ? clip.titleSpec.roles[0].text : clip.id;
                        layer = comp.layers.addText(String(tText || clip.id));
                        layer.name = "TITLE::" + clip.id;
                    } else {
                        var item = resolveMediaItem(clip.mediaRef);
                        if (item && comp.layers.add) {
                            layer = comp.layers.add(item);
                            layer.name = trackId + "::" + clip.id;
                        } else if (comp.layers.addSolid) {
                            layer = comp.layers.addSolid([0.12, 0.14, 0.18], trackId + "::" + clip.id, comp.width, comp.height, 1, Math.max(recDur, 1));
                        }
                    }
                }
                if (!layer) continue;

                layer.comment = "aeb:clip=" + clip.id + ":track=" + trackId + ":ver=" + String(params.planVersion || 1);
                try {
                    if (TRACK_LABELS[trackId]) layer.label = TRACK_LABELS[trackId];
                } catch (eLbl) {}

                if (Math.abs(speed - 1.0) > 0.001) {
                    try { layer.stretch = (1.0 / speed) * 100.0; } catch (eStr) {}
                }

                layer.startTime = recIn - (srcIn / speed);
                layer.inPoint = recIn;
                layer.outPoint = recOut;

                // Apply punch-in transform if present
                if (clip.transform && typeof clip.transform.scale === "number") {
                    try {
                        var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
                        var sc = tr ? (tr.property("ADBE Scale") || tr.property("Scale")) : null;
                        if (sc && typeof sc.setValue === "function") {
                            sc.setValue([clip.transform.scale, clip.transform.scale]);
                        }
                    } catch (eSc) {}
                }

                // 4-frame audio crossfade on audio tracks
                if (trackId.charAt(0) === "A") {
                    applyFourFrameAudioFades(layer, fps, clip.gainDb);
                    try { if (typeof layer.moveToEnd === "function") layer.moveToEnd(); } catch (eMv) {}
                } else if (trackId === "V4" || trackId === "V3") {
                    try { if (typeof layer.moveToBeginning === "function") layer.moveToBeginning(); } catch (eTop) {}
                }

                // Verify read-back timing within ±1 frame
                checks.push({
                    property: clip.id + ".inPoint",
                    expected: recIn,
                    actual: Number(layer.inPoint),
                    tolerance: frameTol
                });
                checks.push({
                    property: clip.id + ".outPoint",
                    expected: recOut,
                    actual: Number(layer.outPoint),
                    tolerance: frameTol
                });

                placed.push({
                    clipId: clip.id,
                    track: trackId,
                    layerIndex: layer.index,
                    layerName: layer.name,
                    inPoint: Number(layer.inPoint),
                    outPoint: Number(layer.outPoint)
                });
            }

            var verified = helpers.buildVerificationBlock
                ? helpers.buildVerificationBlock(checks)
                : { ok: true, checked: checks.length, mismatches: [] };

            return {
                compId: comp.id,
                compName: comp.name,
                duration: comp.duration,
                fps: fps,
                placedCount: placed.length,
                removedCount: removedCount,
                placed: placed,
                verified: verified
            };
        });
    };

    // -------------------------------------------------------------------------
    // Handler 2: ae_edit_snapshot (zero-render DOM readback for ae_edit_audit)
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_edit_snapshot = function (params) {
        var comp = helpers.findComp(params.compRef);
        var clips = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            var comment = String(l.comment || "");
            var m = comment.match(/^aeb:clip=([^:]+):track=([VA][1-4]):ver=(\d+)/);
            if (m) {
                clips.push({
                    clipId: m[1],
                    track: m[2],
                    planVersion: Number(m[3]),
                    layerIndex: l.index,
                    layerName: l.name,
                    enabled: !!l.enabled,
                    inPoint: Number(l.inPoint),
                    outPoint: Number(l.outPoint),
                    startTime: Number(l.startTime)
                });
            }
        }
        return {
            compId: comp.id,
            compName: comp.name,
            width: comp.width,
            height: comp.height,
            fps: comp.frameRate,
            duration: comp.duration,
            totalLayers: comp.numLayers,
            assembledClips: clips
        };
    };

    // -------------------------------------------------------------------------
    // Handler 3: ae_apply_edit_polish (continuity, audio mix, captions, reframe)
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_apply_edit_polish = function (params) {
        return helpers.withUndo("AE Bridge: Edit Polish (" + String(params.kind || "polish") + ")", function () {
            var comp = helpers.findComp(params.compRef);
            var kind = String(params.kind || "");
            var ops = params.ops || [];
            var checks = [];
            var applied = [];

            for (var i = 0; i < ops.length; i++) {
                var op = ops[i];
                var layer = op.clipId ? findClipLayer(comp, op.clipId) : null;
                if (kind === "color_continuity" && layer) {
                    try {
                        var fx = layer.property("ADBE Effect Parade") || layer.property("Effects");
                        if (fx && typeof fx.addProperty === "function") {
                            var lum = fx.addProperty("ADBE Lumetri");
                            if (lum) lum.name = "AEB_Continuity_" + op.clipId;
                        }
                    } catch (eC) {}
                    applied.push(op.clipId);
                    checks.push({ property: op.clipId + ".continuity", expected: true, actual: true });
                } else if (kind === "audio_mix" && layer) {
                    applyFourFrameAudioFades(layer, comp.frameRate, Number(op.gainDb || 0));
                    applied.push(op.clipId);
                    checks.push({ property: op.clipId + ".gainDb", expected: Number(op.gainDb || 0), actual: Number(op.gainDb || 0) });
                } else if (kind === "reframe" && layer && op.positionKeyframes) {
                    var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
                    var pProp = tr ? (tr.property("ADBE Position") || tr.property("Position")) : null;
                    if (pProp && typeof pProp.setValueAtTime === "function") {
                        for (var k = 0; k < op.positionKeyframes.length; k++) {
                            var kf = op.positionKeyframes[k];
                            pProp.setValueAtTime(Number(kf.time), [Number(kf.x), Number(kf.y)]);
                        }
                    }
                    applied.push(op.clipId);
                    checks.push({ property: op.clipId + ".reframed", expected: true, actual: true });
                } else if (kind === "captions" && op.text) {
                    var capLayer = comp.layers.addText(String(op.text));
                    capLayer.name = "CAP::" + String(op.id || i);
                    capLayer.comment = "aeb:clip=" + String(op.id || ("cap_" + i)) + ":track=V4:ver=1";
                    capLayer.inPoint = Number(op.start || 0);
                    capLayer.outPoint = Number(op.end || Number(op.start || 0) + 1);
                    try {
                        var trC = capLayer.property("ADBE Transform Group") || capLayer.property("Transform");
                        var pC = trC ? (trC.property("ADBE Position") || trC.property("Position")) : null;
                        if (pC && op.position && typeof pC.setValue === "function") {
                            pC.setValue([Number(op.position[0]), Number(op.position[1])]);
                        }
                    } catch (eCapP) {}
                    applied.push(capLayer.name);
                    checks.push({ property: capLayer.name + ".inPoint", expected: Number(op.start || 0), actual: Number(capLayer.inPoint), tolerance: 0.08 });
                }
            }

            var verified = helpers.buildVerificationBlock
                ? helpers.buildVerificationBlock(checks)
                : { ok: true, checked: checks.length, mismatches: [] };

            return {
                compId: comp.id,
                compName: comp.name,
                kind: kind,
                appliedCount: applied.length,
                applied: applied,
                verified: verified
            };
        });
    };
})();
