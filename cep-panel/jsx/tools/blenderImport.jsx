// Blender 3D Sequence & Camera Sync Importer for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading blenderImport.jsx");
    }

    function importSequenceFile(firstFilePath, fps) {
        var fileObj = new File(cleanPath(firstFilePath));
        if (!fileObj.exists) {
            throw new Error("Sequence start file does not exist: " + fileObj.fsName);
        }

        var io = new ImportOptions(fileObj);
        io.sequence = true;
        io.forceAlphabetical = true;

        var footage = app.project.importFile(io);
        if (footage && fps && footage.mainSource) {
            try {
                footage.mainSource.conformFrameRate = Number(fps);
            } catch (e) {}
        }
        return footage;
    }

    // 1. ae_import_blender_render
    function importBlenderRenderHandler(params) {
        return withUndo("Import Blender Render Sequence", function () {
            if (!params) throw new Error("Missing parameters for ae_import_blender_render.");
            if (!params.colorFirstFrame) throw new Error("colorFirstFrame path is required.");

            var comp = findComp(params.compRef);
            var fps = params.fps || comp.frameRate || 30;

            // Import main color image sequence
            var colorFootage = importSequenceFile(params.colorFirstFrame, fps);
            var colorLayer = comp.layers.add(colorFootage);
            colorLayer.name = params.layerName || "Blender 3D Render";
            colorLayer.startTime = params.startTime !== undefined ? Number(params.startTime) : 0;
            if (colorFootage.duration > 0) {
                colorLayer.outPoint = colorLayer.startTime + colorFootage.duration;
            }

            var depthLayer = null;
            if (params.depthFirstFrame && params.addDepthPass !== false) {
                try {
                    var depthFootage = importSequenceFile(params.depthFirstFrame, fps);
                    depthLayer = comp.layers.add(depthFootage);
                    depthLayer.name = "Blender Depth Pass";
                    depthLayer.startTime = colorLayer.startTime;
                    depthLayer.enabled = false; // Kept hidden as an effect reference map
                    depthLayer.moveAfter(colorLayer);
                } catch (eDepth) {}
            }

            var shadowLayer = null;
            if (params.shadowFirstFrame && params.addShadowPass !== false) {
                try {
                    var shadowFootage = importSequenceFile(params.shadowFirstFrame, fps);
                    shadowLayer = comp.layers.add(shadowFootage);
                    shadowLayer.name = "Blender Shadow Pass";
                    shadowLayer.startTime = colorLayer.startTime;
                    if (typeof BlendingMode !== "undefined" && BlendingMode.MULTIPLY !== undefined) {
                        try { shadowLayer.blendingMode = BlendingMode.MULTIPLY; } catch (eSm) {}
                    }
                    shadowLayer.moveAfter(colorLayer);
                } catch (eShadow) {}
            }

            var vectorLayer = null;
            if (params.vectorFirstFrame && params.addVectorPass !== false) {
                try {
                    var vectorFootage = importSequenceFile(params.vectorFirstFrame, fps);
                    vectorLayer = comp.layers.add(vectorFootage);
                    vectorLayer.name = "Blender Motion Vectors";
                    vectorLayer.startTime = colorLayer.startTime;
                    vectorLayer.enabled = false; // Utility map for RSMB / Vector Blur
                    vectorLayer.moveAfter(depthLayer || shadowLayer || colorLayer);
                } catch (eVec) {}
            }

            var cryptomatteLayer = null;
            if (params.cryptomatteFirstFrame && params.addCryptomattePass !== false) {
                try {
                    var cryptoFootage = importSequenceFile(params.cryptomatteFirstFrame, fps);
                    cryptomatteLayer = comp.layers.add(cryptoFootage);
                    cryptomatteLayer.name = "Blender Cryptomatte";
                    cryptomatteLayer.startTime = colorLayer.startTime;
                    cryptomatteLayer.enabled = false; // Utility map for Cryptomatte matte extraction
                    cryptomatteLayer.moveAfter(vectorLayer || depthLayer || shadowLayer || colorLayer);
                } catch (eCrypto) {}
            }

            var createdCamera = null;
            var createdNulls = [];

            // Camera Sync from pre-parsed camera tracking data
            if (params.cameraData && params.syncCamera !== false) {
                var camData = params.cameraData;
                var meta = camData.metadata || {};
                var startFrame = meta.startFrame || 1;
                var camFrames = (camData.camera && camData.camera.frames) ? camData.camera.frames : {};

                var camObj = comp.layers.addCamera("Blender Camera", [comp.width / 2, comp.height / 2]);
                camObj.startTime = colorLayer.startTime;

                var posProp = camObj.property("Transform").property("Position");
                var poiProp = camObj.property("Transform").property("Point of Interest");
                var zoomProp = camObj.property("Camera Options").property("Zoom");
                var xRotProp = camObj.property("Transform").property("X Rotation");
                var yRotProp = camObj.property("Transform").property("Y Rotation");
                var zRotProp = camObj.property("Transform").property("Z Rotation");

                for (var frameStr in camFrames) {
                    if (!camFrames.hasOwnProperty(frameStr)) continue;
                    var fNum = parseInt(frameStr, 10);
                    var t = colorLayer.startTime + ((fNum - startFrame) / floatFps(fps));
                    var frameData = camFrames[frameStr];
                    var aeVals = frameData.afterEffects;
                    if (!aeVals) continue;

                    if (aeVals.position) posProp.setValueAtTime(t, aeVals.position);
                    if (aeVals.pointOfInterest) poiProp.setValueAtTime(t, aeVals.pointOfInterest);
                    if (aeVals.zoom !== undefined) zoomProp.setValueAtTime(t, aeVals.zoom);
                    if (aeVals.rotationX !== undefined && xRotProp) xRotProp.setValueAtTime(t, aeVals.rotationX);
                    if (aeVals.rotationY !== undefined && yRotProp) yRotProp.setValueAtTime(t, aeVals.rotationY);
                    if (aeVals.rotationZ !== undefined && zRotProp) zRotProp.setValueAtTime(t, aeVals.rotationZ);
                }

                createdCamera = camObj.name;

                // Create 3D Null targets for scene objects
                if (camData.objects) {
                    for (var objName in camData.objects) {
                        if (!camData.objects.hasOwnProperty(objName)) continue;
                        var objFrames = camData.objects[objName].frames;
                        if (!objFrames) continue;

                        var nullL = comp.layers.addNull();
                        nullL.name = "Blender_" + objName;
                        nullL.threeDLayer = true;
                        nullL.startTime = colorLayer.startTime;
                        var nullPos = nullL.property("Transform").property("Position");

                        for (var oFStr in objFrames) {
                            if (!objFrames.hasOwnProperty(oFStr)) continue;
                            var ofNum = parseInt(oFStr, 10);
                            var ot = colorLayer.startTime + ((ofNum - startFrame) / floatFps(fps));
                            var oAe = objFrames[oFStr].afterEffectsPosition;
                            if (oAe) nullPos.setValueAtTime(ot, oAe);
                        }

                        createdNulls.push(nullL.name);
                    }
                }
            }

            return {
                imported: true,
                compName: comp.name,
                colorLayer: colorLayer.name,
                depthLayer: depthLayer ? depthLayer.name : null,
                shadowLayer: shadowLayer ? shadowLayer.name : null,
                vectorLayer: vectorLayer ? vectorLayer.name : null,
                cryptomatteLayer: cryptomatteLayer ? cryptomatteLayer.name : null,
                camera: createdCamera,
                nullCount: createdNulls.length,
                nulls: createdNulls
            };
        });
    }

    function floatFps(f) {
        var num = Number(f);
        return num > 0 ? num : 30.0;
    }

    // 2. ae_depth_effects
    function applyDepthEffectsHandler(params) {
        return withUndo("AE Bridge: ae_depth_effects", function () {
            if (!params) throw new Error("Missing parameters for ae_depth_effects.");
            var comp = findComp(params.compRef);
            var depthLayer = findLayer(comp, params.depthLayerRef);
            var targetLayer = params.targetLayerRef ? findLayer(comp, params.targetLayerRef) : comp.layer(1);
            var effects = params.effects || ["dof"];

            var applied = [];
            var fogAdj = null;
            var trackMatteMode = null;
            var wantsDof = containsEffect(effects, "dof");
            var wantsFog = containsEffect(effects, "fog");

            // Pre-validate fog track matte support before mutating targetLayer with dof
            var aeVer = (typeof app !== "undefined" && app && app.version !== undefined && app.version !== null) ? String(app.version) : "unknown";
            if (wantsFog) {
                if (typeof TrackMatteType === "undefined" || typeof TrackMatteType.LUMA === "undefined") {
                    throw new Error("unsupported in AE " + aeVer + ": TrackMatteType.LUMA is unavailable.");
                }
                if (targetLayer instanceof AVLayer && typeof targetLayer.setTrackMatte !== "function") {
                    var willBeAdjacent = (depthLayer.index === targetLayer.index - 1);
                    if (!willBeAdjacent) {
                        throw new Error(
                            "unsupported in AE " + aeVer +
                            ": Non-adjacent track matte requires AE 23.0+ (layer.setTrackMatte). Place depth layer '" +
                            depthLayer.name + "' (index " + depthLayer.index + ") directly above '" +
                            targetLayer.name + "' for legacy track matte fallback, or upgrade to AE 23.0+."
                        );
                    }
                }
            }

            // A. Depth of Field (Camera Lens Blur using depth map)
            if (wantsDof) {
                var lensBlur = targetLayer.property("Effects").addProperty("ADBE Camera Lens Blur");
                if (lensBlur) {
                    try {
                        lensBlur.name = "Depth of Field (Blender Z)";
                        // Set depth map layer reference
                        if (lensBlur.property("Blur Map")) {
                            lensBlur.property("Blur Map").setValue(depthLayer.index);
                        }
                        if (lensBlur.property("Blur Radius")) {
                            lensBlur.property("Blur Radius").setValue(params.dofRadius !== undefined ? Number(params.dofRadius) : 15);
                        }
                        applied.push("dof");
                    } catch (eDof) {}
                }
            }

            // B. Atmospheric Gradient Fog
            if (wantsFog) {
                fogAdj = comp.layers.addSolid([1, 1, 1], "Atmospheric Fog (Depth Matte)", comp.width, comp.height, 1, comp.duration);
                fogAdj.adjustmentLayer = true;
                fogAdj.moveBefore(targetLayer);

                var tintFx = fogAdj.property("Effects").addProperty("ADBE Tint");
                if (tintFx) {
                    try {
                        var fogCol = params.fogColor ? toColor(params.fogColor) : [0.75, 0.82, 0.95];
                        tintFx.property("Map White To").setValue(fogCol);
                    } catch (eFog) {}
                }

                // Set track matte to depth layer with runtime AE 23.0+ feature detection and legacy fallback
                if (typeof fogAdj.setTrackMatte === "function") {
                    try {
                        fogAdj.setTrackMatte(depthLayer, TrackMatteType.LUMA);
                        trackMatteMode = "setTrackMatte";
                    } catch (eSetTm) {
                        try { fogAdj.remove(); } catch (eRmTm) {}
                        throw new Error("Failed to apply depth track matte via setTrackMatte in AE " + aeVer + ": " + (eSetTm.message || eSetTm));
                    }
                } else {
                    // Legacy AE < 23.0 only supports track mattes when the matte layer is immediately above the matted layer
                    var isAdjacentAbove = (depthLayer.index === fogAdj.index - 1);
                    var hasLegacyTrackMatte = false;
                    try {
                        hasLegacyTrackMatte = ("trackMatteType" in fogAdj) || (typeof fogAdj.trackMatteType !== "undefined");
                    } catch (eChkLegacy) {
                        hasLegacyTrackMatte = false;
                    }

                    if (isAdjacentAbove && hasLegacyTrackMatte) {
                        try {
                            fogAdj.trackMatteType = TrackMatteType.LUMA;
                            trackMatteMode = "legacy_adjacent";
                        } catch (eLegacySet) {
                            try { fogAdj.remove(); } catch (eRmLeg) {}
                            throw new Error("Failed to apply legacy depth track matte in AE " + aeVer + ": " + (eLegacySet.message || eLegacySet));
                        }
                    } else {
                        try { fogAdj.remove(); } catch (eRmUn) {}
                        throw new Error(
                            "unsupported in AE " + aeVer +
                            ": Non-adjacent track matte requires AE 23.0+ (layer.setTrackMatte). Place depth layer '" +
                            depthLayer.name + "' (index " + depthLayer.index + ") directly above '" +
                            targetLayer.name + "' for legacy track matte fallback, or upgrade to AE 23.0+."
                        );
                    }
                }

                applied.push("fog");
            }

            return {
                applied: applied,
                compId: comp.id,
                compName: comp.name,
                depthLayer: depthLayer.name,
                depthLayerIndex: depthLayer.index,
                targetLayer: targetLayer.name,
                targetLayerIndex: targetLayer.index,
                fogLayer: fogAdj ? fogAdj.name : null,
                fogLayerIndex: fogAdj ? fogAdj.index : null,
                trackMatteMode: trackMatteMode
            };
        });
    }

    function containsEffect(arr, name) {
        if (!arr || !(arr instanceof Array)) return false;
        var n = name.toLowerCase();
        for (var i = 0; i < arr.length; i++) {
            if (String(arr[i]).toLowerCase() === n) return true;
        }
        return false;
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_import_blender_render = importBlenderRenderHandler;
    h.importBlenderRender = importBlenderRenderHandler;
    h.ae_depth_effects = applyDepthEffectsHandler;
    h.applyDepthEffects = applyDepthEffectsHandler;
})();
