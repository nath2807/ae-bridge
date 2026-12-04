// Scene Graph Export & Reconstruction Tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading scenegraph.jsx");
    }

    function serializeKeyframes(prop) {
        if (!prop || !prop.numKeys || prop.numKeys <= 0) return null;
        var out = [];
        for (var k = 1; k <= prop.numKeys; k++) {
            var entry = {
                time: Math.round(prop.keyTime(k) * 10000) / 10000,
                value: prop.keyValue(k)
            };
            try {
                var inE = prop.keyInTemporalEase(k);
                var outE = prop.keyOutTemporalEase(k);
                if (inE && inE.length > 0 && inE[0]) entry.inInfluence = inE[0].influence;
                if (outE && outE.length > 0 && outE[0]) entry.outInfluence = outE[0].influence;
            } catch (eEase) {}
            out.push(entry);
        }
        return out;
    }

    function extractShapeItems(container, includeKeyframes) {
        var out = [];
        if (!container || !container.numProperties) return out;
        for (var i = 1; i <= container.numProperties; i++) {
            var p = container.property(i);
            if (!p || p.enabled === false) continue;
            var mn = p.matchName;
            if (mn === "ADBE Vector Group") {
                var inner = p.property("ADBE Vectors Group");
                out.push({
                    kind: "group",
                    name: p.name,
                    items: extractShapeItems(inner, includeKeyframes)
                });
            } else if (mn === "ADBE Vector Shape - Rect") {
                var rSize = p.property("ADBE Vector Rect Size");
                var rPos = p.property("ADBE Vector Rect Position");
                var rRnd = p.property("ADBE Vector Rect Roundness");
                var rObj = {
                    kind: "rect",
                    name: p.name,
                    size: rSize ? rSize.value : [100, 100],
                    position: rPos ? rPos.value : [0, 0],
                    roundness: rRnd ? rRnd.value : 0
                };
                if (includeKeyframes) {
                    var rKf = {};
                    if (rSize && rSize.numKeys > 0) rKf.size = serializeKeyframes(rSize);
                    if (rPos && rPos.numKeys > 0) rKf.position = serializeKeyframes(rPos);
                    if (rRnd && rRnd.numKeys > 0) rKf.roundness = serializeKeyframes(rRnd);
                    rObj.keyframes = rKf;
                }
                out.push(rObj);
            } else if (mn === "ADBE Vector Shape - Ellipse") {
                var eSize = p.property("ADBE Vector Ellipse Size");
                var ePos = p.property("ADBE Vector Ellipse Position");
                var eObj = {
                    kind: "ellipse",
                    name: p.name,
                    size: eSize ? eSize.value : [100, 100],
                    position: ePos ? ePos.value : [0, 0]
                };
                if (includeKeyframes) {
                    var eKf = {};
                    if (eSize && eSize.numKeys > 0) eKf.size = serializeKeyframes(eSize);
                    if (ePos && ePos.numKeys > 0) eKf.position = serializeKeyframes(ePos);
                    eObj.keyframes = eKf;
                }
                out.push(eObj);
            } else if (mn === "ADBE Vector Shape - Star") {
                var sType = p.property("ADBE Vector Star Type");
                var sPts = p.property("ADBE Vector Star Points");
                var sPos = p.property("ADBE Vector Star Position");
                var sRot = p.property("ADBE Vector Star Rotation");
                var sOut = p.property("ADBE Vector Star Outer Radius");
                var sIn = p.property("ADBE Vector Star Inner Radius");
                out.push({
                    kind: "star",
                    name: p.name,
                    starType: sType ? sType.value : 1,
                    points: sPts ? sPts.value : 5,
                    position: sPos ? sPos.value : [0, 0],
                    rotation: sRot ? sRot.value : 0,
                    outerRadius: sOut ? sOut.value : 100,
                    innerRadius: sIn ? sIn.value : 50
                });
            } else if (mn === "ADBE Vector Shape - Group") {
                try {
                    var pathProp = p.property("ADBE Vector Shape");
                    var shVal = pathProp ? pathProp.value : null;
                    if (shVal) {
                        out.push({
                            kind: "path",
                            name: p.name,
                            vertices: shVal.vertices || [],
                            inTangents: shVal.inTangents || [],
                            outTangents: shVal.outTangents || [],
                            closed: !!shVal.closed
                        });
                    }
                } catch (ePath) {}
            } else if (mn === "ADBE Vector Graphic - Fill") {
                var fCol = p.property("ADBE Vector Fill Color");
                var fOp = p.property("ADBE Vector Fill Opacity");
                var fObj = {
                    kind: "fill",
                    name: p.name,
                    color: fCol ? fCol.value : [1, 1, 1],
                    opacity: fOp ? fOp.value : 100
                };
                if (includeKeyframes && fOp && fOp.numKeys > 0) {
                    fObj.keyframes = { opacity: serializeKeyframes(fOp) };
                }
                out.push(fObj);
            } else if (mn === "ADBE Vector Graphic - Stroke") {
                var stCol = p.property("ADBE Vector Stroke Color");
                var stOp = p.property("ADBE Vector Stroke Opacity");
                var stW = p.property("ADBE Vector Stroke Width");
                var stCap = p.property("ADBE Vector Stroke Line Cap");
                var stJoin = p.property("ADBE Vector Stroke Line Join");
                var stObj = {
                    kind: "stroke",
                    name: p.name,
                    color: stCol ? stCol.value : [1, 1, 1],
                    opacity: stOp ? stOp.value : 100,
                    width: stW ? stW.value : 2,
                    lineCap: stCap ? stCap.value : 2,
                    lineJoin: stJoin ? stJoin.value : 2
                };
                if (includeKeyframes) {
                    var stKf = {};
                    if (stOp && stOp.numKeys > 0) stKf.opacity = serializeKeyframes(stOp);
                    if (stW && stW.numKeys > 0) stKf.width = serializeKeyframes(stW);
                    stObj.keyframes = stKf;
                }
                out.push(stObj);
            } else if (mn === "ADBE Vector Filter - Trim") {
                var tStart = p.property("ADBE Vector Trim Start");
                var tEnd = p.property("ADBE Vector Trim End");
                var tOff = p.property("ADBE Vector Trim Offset");
                var tObj = {
                    kind: "trim",
                    name: p.name,
                    start: tStart ? tStart.value : 0,
                    end: tEnd ? tEnd.value : 100,
                    offset: tOff ? tOff.value : 0
                };
                if (includeKeyframes) {
                    var tKf = {};
                    if (tStart && tStart.numKeys > 0) tKf.start = serializeKeyframes(tStart);
                    if (tEnd && tEnd.numKeys > 0) tKf.end = serializeKeyframes(tEnd);
                    if (tOff && tOff.numKeys > 0) tKf.offset = serializeKeyframes(tOff);
                    tObj.keyframes = tKf;
                }
                out.push(tObj);
            }
        }
        return out;
    }

    function exportSceneGraph(params) {
        var comp = findComp(params ? params.compRef : null);
        var includeKeyframes = !!(params && params.includeKeyframes);
        var includeShapes = !!(params && params.includeShapes);

        var scene = {
            version: "2.1",
            comp: {
                id: comp.id,
                name: comp.name,
                width: comp.width,
                height: comp.height,
                duration: comp.duration,
                frameRate: comp.frameRate,
                pixelAspect: comp.pixelAspect,
                bgColor: [comp.bgColor[0], comp.bgColor[1], comp.bgColor[2]],
                numLayers: comp.numLayers
            },
            layers: []
        };

        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var layerType = "unknown";

            if (layer instanceof TextLayer) {
                layerType = "text";
            } else if (layer instanceof CameraLayer) {
                layerType = "camera";
            } else if (layer instanceof LightLayer) {
                layerType = "light";
            } else if (layer.source instanceof CompItem) {
                layerType = "comp";
            } else if (layer.source && layer.source.mainSource instanceof SolidSource) {
                layerType = layer.nullLayer ? "null" : (layer.adjustmentLayer ? "adjustment" : "solid");
            } else if (layer.source instanceof FootageItem) {
                layerType = "footage";
            } else if (layer instanceof ShapeLayer) {
                layerType = "shape";
            }

            var layerData = {
                index: layer.index,
                name: layer.name,
                type: layerType,
                inPoint: Math.round(layer.inPoint * 1000) / 1000,
                outPoint: Math.round(layer.outPoint * 1000) / 1000,
                startTime: Math.round(layer.startTime * 1000) / 1000,
                threeD: !!layer.threeDLayer,
                enabled: !!layer.enabled,
                parentIndex: layer.parent ? layer.parent.index : null
            };

            // Transform
            try {
                var t = layer.transform;
                var transformData = {};
                if (t.position) transformData.position = t.position.value;
                if (t.scale) transformData.scale = t.scale.value;
                if (t.rotation) transformData.rotation = t.rotation.value;
                if (t.opacity) transformData.opacity = t.opacity.value;
                if (t.anchorPoint) transformData.anchorPoint = t.anchorPoint.value;
                if (includeKeyframes) {
                    var trKfs = {};
                    if (t.position && t.position.numKeys > 0) trKfs.position = serializeKeyframes(t.position);
                    if (t.scale && t.scale.numKeys > 0) trKfs.scale = serializeKeyframes(t.scale);
                    if (t.rotation && t.rotation.numKeys > 0) trKfs.rotation = serializeKeyframes(t.rotation);
                    if (t.opacity && t.opacity.numKeys > 0) trKfs.opacity = serializeKeyframes(t.opacity);
                    if (t.anchorPoint && t.anchorPoint.numKeys > 0) trKfs.anchorPoint = serializeKeyframes(t.anchorPoint);
                    transformData.keyframes = trKfs;
                }
                layerData.transform = transformData;
            } catch (eTr) {}

            // Text content if applicable
            if (layerType === "text") {
                try {
                    var sourceText = layer.property("Source Text");
                    if (sourceText && sourceText.value) {
                        var textDoc = sourceText.value;
                        var fillCol = null;
                        try { if (textDoc.applyFill) fillCol = textDoc.fillColor; } catch (eFc) {}
                        layerData.text = {
                            content: textDoc.text,
                            fontSize: textDoc.fontSize,
                            font: textDoc.font,
                            fillColor: fillCol,
                            justification: String(textDoc.justification)
                        };
                    }
                } catch (eTxt) {}
            }

            // Shape vector tree if requested
            if (layerType === "shape" && includeShapes) {
                try {
                    var rootVecs = layer.property("ADBE Root Vectors Group");
                    layerData.shapes = extractShapeItems(rootVecs, includeKeyframes);
                } catch (eShp) {}
            }

            // Solid / color if applicable
            if (layerType === "solid" && layer.source && layer.source.mainSource) {
                try {
                    layerData.solid = {
                        color: layer.source.mainSource.color,
                        width: layer.source.width,
                        height: layer.source.height
                    };
                } catch (eSol) {}
            }

            // Effects
            try {
                var fxGroup = layer.property("ADBE Effect Parade");
                if (fxGroup && fxGroup.numProperties > 0) {
                    layerData.effects = [];
                    for (var f = 1; f <= fxGroup.numProperties; f++) {
                        var fx = fxGroup.property(f);
                        if (fx) {
                            layerData.effects.push({
                                name: fx.name,
                                matchName: fx.matchName,
                                enabled: !!fx.enabled
                            });
                        }
                    }
                }
            } catch (eFx) {}

            scene.layers.push(layerData);
        }

        return scene;
    }

    function applySceneGraph(params) {
        if (!params || !params.scene) {
            throw new Error("Missing 'scene' payload for applySceneGraph.");
        }
        var scene = params.scene;

        return withUndo("Apply Scene Graph", function () {
            var compData = scene.comp || {};
            var compName = compData.name || ("Reconstructed_" + Date.now());
            var width = compData.width || 1920;
            var height = compData.height || 1080;
            var pixelAspect = compData.pixelAspect || 1;
            var duration = compData.duration || 10;
            var frameRate = compData.frameRate || 30;

            var comp = app.project.items.addComp(compName, width, height, pixelAspect, duration, frameRate);
            if (compData.bgColor && compData.bgColor instanceof Array) {
                comp.bgColor = compData.bgColor;
            }

            var layers = scene.layers || [];
            var createdLayers = {};

            // Add layers in reverse index order so index 1 ends up on top
            for (var i = layers.length - 1; i >= 0; i--) {
                var lData = layers[i];
                var newLayer = null;

                if (lData.type === "text") {
                    var txtContent = (lData.text && lData.text.content) ? lData.text.content : (lData.name || "Text");
                    newLayer = comp.layers.addText(txtContent);
                    if (lData.text) {
                        try {
                            var textProp = newLayer.property("Source Text");
                            var doc = textProp.value;
                            if (lData.text.fontSize) doc.fontSize = Number(lData.text.fontSize);
                            if (lData.text.font) doc.font = String(lData.text.font);
                            if (lData.text.fillColor && lData.text.fillColor instanceof Array) {
                                doc.fillColor = lData.text.fillColor;
                            }
                            textProp.setValue(doc);
                        } catch (eDoc) {}
                    }
                } else if (lData.type === "adjustment") {
                    newLayer = comp.layers.addSolid([1, 1, 1], lData.name || "Adjustment Layer", width, height, pixelAspect, duration);
                    newLayer.adjustmentLayer = true;
                } else if (lData.type === "solid") {
                    var sCol = (lData.solid && lData.solid.color) ? lData.solid.color : [0.5, 0.5, 0.5];
                    var sW = (lData.solid && lData.solid.width) ? lData.solid.width : width;
                    var sH = (lData.solid && lData.solid.height) ? lData.solid.height : height;
                    newLayer = comp.layers.addSolid(sCol, lData.name || "Solid", sW, sH, pixelAspect, duration);
                } else if (lData.type === "null") {
                    newLayer = comp.layers.addNull();
                    newLayer.name = lData.name || "Null";
                } else if (lData.type === "camera") {
                    newLayer = comp.layers.addCamera(lData.name || "Camera", [width / 2, height / 2]);
                } else if (lData.type === "light") {
                    newLayer = comp.layers.addLight(lData.name || "Light", [width / 2, height / 2]);
                } else if (lData.type === "shape") {
                    newLayer = comp.layers.addShape();
                    newLayer.name = lData.name || "Shape";
                }

                if (newLayer) {
                    if (lData.name) newLayer.name = lData.name;
                    if (lData.threeD && newLayer.canSetThreeD) newLayer.threeDLayer = true;

                    // Set transform
                    if (lData.transform) {
                        try {
                            var tr = newLayer.transform;
                            if (lData.transform.position && tr.position) tr.position.setValue(lData.transform.position);
                            if (lData.transform.scale && tr.scale) tr.scale.setValue(lData.transform.scale);
                            if (lData.transform.rotation && tr.rotation) tr.rotation.setValue(lData.transform.rotation);
                            if (lData.transform.opacity !== undefined && tr.opacity) tr.opacity.setValue(lData.transform.opacity);
                        } catch (eTr) {}
                    }

                    // Restore effects when specified
                    if (lData.effects && lData.effects instanceof Array) {
                        try {
                            var fxParade = newLayer.property("ADBE Effect Parade");
                            if (fxParade) {
                                for (var fxIdx = 0; fxIdx < lData.effects.length; fxIdx++) {
                                    var fxSpec = lData.effects[fxIdx];
                                    var fxKey = fxSpec ? (fxSpec.matchName || fxSpec.name) : null;
                                    if (!fxKey) continue;
                                    try {
                                        var addedFx = fxParade.addProperty(String(fxKey));
                                        if (addedFx && fxSpec.enabled === false) addedFx.enabled = false;
                                        if (addedFx && fxSpec.properties) {
                                            for (var pKey in fxSpec.properties) {
                                                if (!fxSpec.properties.hasOwnProperty(pKey)) continue;
                                                try {
                                                    var fxProp = addedFx.property(pKey);
                                                    if (fxProp) fxProp.setValue(fxSpec.properties[pKey]);
                                                } catch (eFxProp) {}
                                            }
                                        }
                                    } catch (eAddFx) {}
                                }
                            }
                        } catch (eFxArr) {}
                    }

                    if (lData.inPoint !== undefined) newLayer.inPoint = lData.inPoint;
                    if (lData.outPoint !== undefined) newLayer.outPoint = lData.outPoint;

                    createdLayers[lData.index] = newLayer;
                }
            }

            // Restore parenting
            for (var p = 0; p < layers.length; p++) {
                var pData = layers[p];
                if (pData.parentIndex && createdLayers[pData.index] && createdLayers[pData.parentIndex]) {
                    try {
                        createdLayers[pData.index].parent = createdLayers[pData.parentIndex];
                    } catch (eParent) {}
                }
            }

            return {
                compId: comp.id,
                compName: comp.name,
                numLayers: comp.numLayers,
                success: true
            };
        });
    }

    var h = $.global.aeBridge.handlers;
    h.ae_export_scene_graph = exportSceneGraph;
    h.exportSceneGraph = exportSceneGraph;
    h.ae_apply_scene_graph = applySceneGraph;
    h.applySceneGraph = applySceneGraph;
})();
