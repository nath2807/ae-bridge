// Layer tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading layers.jsx");
    }

    var BLEND_MODES = {
        "normal": BlendingMode.NORMAL,
        "dissolve": BlendingMode.DISSOLVE,
        "darken": BlendingMode.DARKEN,
        "multiply": BlendingMode.MULTIPLY,
        "colorburn": BlendingMode.COLOR_BURN,
        "classiccolorburn": BlendingMode.CLASSIC_COLOR_BURN,
        "linearburn": BlendingMode.LINEAR_BURN,
        "darkercolor": BlendingMode.DARKER_COLOR,
        "add": BlendingMode.ADD,
        "lighten": BlendingMode.LIGHTEN,
        "screen": BlendingMode.SCREEN,
        "colordodge": BlendingMode.COLOR_DODGE,
        "classiccolordodge": BlendingMode.CLASSIC_COLOR_DODGE,
        "lineardodge": BlendingMode.LINEAR_DODGE,
        "lightercolor": BlendingMode.LIGHTER_COLOR,
        "overlay": BlendingMode.OVERLAY,
        "softlight": BlendingMode.SOFT_LIGHT,
        "hardlight": BlendingMode.HARD_LIGHT,
        "vividlight": BlendingMode.VIVID_LIGHT,
        "linearlight": BlendingMode.LINEAR_LIGHT,
        "pinlight": BlendingMode.PIN_LIGHT,
        "hardmix": BlendingMode.HARD_MIX,
        "difference": BlendingMode.DIFFERENCE,
        "exclusion": BlendingMode.EXCLUSION,
        "subtract": BlendingMode.SUBTRACT,
        "divide": BlendingMode.DIVIDE,
        "hue": BlendingMode.HUE,
        "saturation": BlendingMode.SATURATION,
        "color": BlendingMode.COLOR,
        "luminosity": BlendingMode.LUMINOSITY
    };

    function addSolid(params) {
        return withUndo("Add Solid Layer", function () {
            if (!params || !params.name) {
                throw new Error("Solid layer name is required.");
            }
            if (!params.color) {
                throw new Error("Solid layer color is required.");
            }
            var comp = findComp(params.compRef);
            var color = toColor(params.color);
            var width = params.width !== undefined ? Number(params.width) : comp.width;
            var height = params.height !== undefined ? Number(params.height) : comp.height;
            var solid = comp.layers.addSolid(color, String(params.name), width, height, comp.pixelAspect, comp.duration);
            if (params.adjustment) {
                solid.adjustmentLayer = true;
            }
            return layerSummary(solid);
        });
    }

    function addNull(params) {
        return withUndo("Add Null Layer", function () {
            var comp = findComp(params ? params.compRef : null);
            var nullLayer = comp.layers.addNull(comp.duration);
            if (params && params.name) {
                nullLayer.name = String(params.name);
            }
            return layerSummary(nullLayer);
        });
    }

    function addText(params) {
        app.beginUndoGroup("AE Bridge: ae_add_text");
        try {
            var comp = findComp(params ? params.compRef : null);
            var textStr = params && params.text !== undefined ? String(params.text) : "";
            var isBoxText = !!(params && params.boxSize && params.boxSize.length >= 2);
            var boxW = 0;
            var boxH = 0;

            if (isBoxText) {
                boxW = Number(params.boxSize[0]);
                boxH = Number(params.boxSize[1]);
                if (isNaN(boxW) || isNaN(boxH) || boxW <= 0 || boxH <= 0) {
                    throw new Error("boxSize must be [width, height] with positive numbers.");
                }
            }
            if (params && params.allCaps !== undefined && typeof FontCapsOption === "undefined") {
                throw new Error(
                    "unsupported in AE " + app.version + ": setting allCaps requires FontCapsOption (AE 24.0+)"
                );
            }

            var textLayer = null;
            if (isBoxText) {
                textLayer = comp.layers.addBoxText([boxW, boxH], textStr);
            } else {
                textLayer = comp.layers.addText(textStr);
            }

            try {
                var textPropGroup = textLayer.property("ADBE Text Properties");
                var sourceTextProp = textPropGroup ? textPropGroup.property("ADBE Text Document") : textLayer.property("Source Text");
                var textDoc = sourceTextProp.value;
                textDoc.text = textStr;

                if (params) {
                    if (params.font) {
                        textDoc.font = String(params.font);
                    }
                    var fontSize = params.fontSize !== undefined ? Number(params.fontSize) : 100;
                    textDoc.fontSize = fontSize;

                    if (params.fillColor !== undefined) {
                        textDoc.fillColor = toColor(params.fillColor);
                        textDoc.applyFill = true;
                    }

                    if (params.strokeColor !== undefined) {
                        textDoc.strokeColor = toColor(params.strokeColor);
                        if (params.applyStroke === undefined) {
                            textDoc.applyStroke = true;
                        }
                    }
                    if (params.applyStroke !== undefined) {
                        textDoc.applyStroke = !!params.applyStroke;
                    }
                    if (params.strokeWidth !== undefined) {
                        textDoc.strokeWidth = Number(params.strokeWidth);
                    }

                    if (params.tracking !== undefined) {
                        textDoc.tracking = Number(params.tracking);
                    }
                    if (params.leading !== undefined) {
                        textDoc.leading = Number(params.leading);
                    }
                    if (params.baselineShift !== undefined) {
                        textDoc.baselineShift = Number(params.baselineShift);
                    }

                    if (params.fauxBold !== undefined) {
                        try {
                            textDoc.fauxBold = !!params.fauxBold;
                        } catch (eBold) {
                            throw new Error(
                                "unsupported in AE " + app.version + ": setting fauxBold requires AE 24.0+ (" + (eBold.message || eBold.toString()) + ")"
                            );
                        }
                    }
                    if (params.fauxItalic !== undefined) {
                        try {
                            textDoc.fauxItalic = !!params.fauxItalic;
                        } catch (eItal) {
                            throw new Error(
                                "unsupported in AE " + app.version + ": setting fauxItalic requires AE 24.0+ (" + (eItal.message || eItal.toString()) + ")"
                            );
                        }
                    }
                    if (params.allCaps !== undefined) {
                        textDoc.fontCapsOption = params.allCaps
                            ? FontCapsOption.FONT_ALL_CAPS
                            : FontCapsOption.FONT_NORMAL_CAPS;
                    }

                    if (params.justification) {
                        var just = String(params.justification).toLowerCase().replace(/[\s_-]/g, "");
                        if (just === "left" || just === "leftjustify") {
                            textDoc.justification = ParagraphJustification.LEFT_JUSTIFY;
                        } else if (just === "center" || just === "centerjustify") {
                            textDoc.justification = ParagraphJustification.CENTER_JUSTIFY;
                        } else if (just === "right" || just === "rightjustify") {
                            textDoc.justification = ParagraphJustification.RIGHT_JUSTIFY;
                        } else if (just === "fulljustifylastlineleft") {
                            textDoc.justification = ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT;
                        } else if (just === "fulljustifylastlineright") {
                            textDoc.justification = ParagraphJustification.FULL_JUSTIFY_LASTLINE_RIGHT;
                        } else if (just === "fulljustifylastlinecenter") {
                            textDoc.justification = ParagraphJustification.FULL_JUSTIFY_LASTLINE_CENTER;
                        } else if (just === "fulljustifylastlinefull") {
                            textDoc.justification = ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL;
                        }
                    }
                }
                sourceTextProp.setValue(textDoc);

                var pos = [comp.width / 2, comp.height / 2];
                if (params && params.position && params.position.length >= 2) {
                    if (params.position.length >= 3) {
                        pos = [Number(params.position[0]), Number(params.position[1]), Number(params.position[2])];
                    } else {
                        pos = [Number(params.position[0]), Number(params.position[1])];
                    }
                }
                textLayer.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
                if (params && params.perCharacter3D !== undefined) {
                    try {
                        textLayer.threeDPerChar = !!params.perCharacter3D;
                    } catch (ePc3d) {}
                }
            } catch (eApply) {
                try { textLayer.remove(); } catch (eRm) {}
                throw eApply;
            }

            var summary = layerSummary(textLayer);
            summary.boxText = isBoxText;
            summary.perCharacter3D = !!textLayer.threeDPerChar;
            if (isBoxText) {
                summary.boxTextSize = [boxW, boxH];
            }
            return summary;
        } finally {
            app.endUndoGroup();
        }
    }

    function addShape(params) {
        return withUndo("Add Shape Layer", function () {
            if (!params || !params.shape) {
                throw new Error("shape type is required ('rectangle', 'ellipse', 'star', or 'polygon').");
            }
            if (!params.size || params.size.length < 2) {
                throw new Error("size [width, height] is required.");
            }
            var comp = findComp(params.compRef);
            var shapeLayer = comp.layers.addShape();
            if (params.name) {
                shapeLayer.name = String(params.name);
            }

            var rootGroup = shapeLayer.property("ADBE Root Vectors Group");
            var shapeGroup = rootGroup.addProperty("ADBE Vector Group");
            var vectors = shapeGroup.property("ADBE Vectors Group");

            var w = Number(params.size[0]);
            var h = Number(params.size[1]);
            var shapeType = String(params.shape).toLowerCase();

            if (shapeType === "rectangle") {
                var rect = vectors.addProperty("ADBE Vector Shape - Rect");
                rect.property("ADBE Vector Rect Size").setValue([w, h]);
                if (params.roundness !== undefined) {
                    rect.property("ADBE Vector Rect Roundness").setValue(Number(params.roundness));
                }
            } else if (shapeType === "ellipse") {
                var ellipse = vectors.addProperty("ADBE Vector Shape - Ellipse");
                ellipse.property("ADBE Vector Ellipse Size").setValue([w, h]);
            } else if (shapeType === "star") {
                var star = vectors.addProperty("ADBE Vector Shape - Star");
                star.property("ADBE Vector Star Type").setValue(1);
                star.property("ADBE Vector Star Outer Radius").setValue(Math.max(w, h) / 2);
                star.property("ADBE Vector Star Inner Radius").setValue(Math.min(w, h) / 4);
                if (params.roundness !== undefined) {
                    star.property("ADBE Vector Star Outer Roundness").setValue(Number(params.roundness));
                }
            } else if (shapeType === "polygon") {
                var poly = vectors.addProperty("ADBE Vector Shape - Star");
                poly.property("ADBE Vector Star Type").setValue(2);
                poly.property("ADBE Vector Star Outer Radius").setValue(Math.max(w, h) / 2);
                if (params.roundness !== undefined) {
                    poly.property("ADBE Vector Star Outer Roundness").setValue(Number(params.roundness));
                }
            } else {
                throw new Error("Unsupported shape type: " + params.shape);
            }

            var hasFill = (params.fillColor !== undefined);
            var hasStroke = (params.strokeColor !== undefined || params.strokeWidth !== undefined);

            if (!hasFill && !hasStroke) {
                hasFill = true;
                params.fillColor = [1, 1, 1];
            }

            if (hasFill) {
                var fill = vectors.addProperty("ADBE Vector Graphic - Fill");
                fill.property("ADBE Vector Fill Color").setValue(toColor(params.fillColor));
            }

            if (hasStroke) {
                var stroke = vectors.addProperty("ADBE Vector Graphic - Stroke");
                if (params.strokeColor !== undefined) {
                    stroke.property("ADBE Vector Stroke Color").setValue(toColor(params.strokeColor));
                }
                var sWidth = params.strokeWidth !== undefined ? Number(params.strokeWidth) : 2;
                stroke.property("ADBE Vector Stroke Width").setValue(sWidth);
            }

            return layerSummary(shapeLayer);
        });
    }

    function addCamera(params) {
        return withUndo("Add Camera Layer", function () {
            var comp = findComp(params ? params.compRef : null);
            var name = params && params.name ? String(params.name) : "Camera 1";
            var centerPoint = [comp.width / 2, comp.height / 2];
            var camera = comp.layers.addCamera(name, centerPoint);

            var focalLengthMap = {
                "35mm": 35,
                "50mm": 50,
                "85mm": 85
            };
            var fl = 50;
            if (params && params.preset) {
                var p = String(params.preset).toLowerCase();
                if (focalLengthMap.hasOwnProperty(p)) {
                    fl = focalLengthMap[p];
                }
            }
            var zoomVal = (comp.width * fl) / 36.0;

            try {
                var camOptions = camera.property("ADBE Camera Options Group");
                if (camOptions) {
                    var zoomProp = camOptions.property("ADBE Camera Zoom");
                    if (zoomProp) zoomProp.setValue(zoomVal);
                    var focusProp = camOptions.property("ADBE Camera Focus Distance");
                    if (focusProp) focusProp.setValue(zoomVal);
                }
            } catch (e) {}

            if (params && params.position && params.position.length >= 3) {
                var pos = [Number(params.position[0]), Number(params.position[1]), Number(params.position[2])];
                camera.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
            }

            var camType = (params && params.cameraType) ? String(params.cameraType).toLowerCase() : "twonode";
            if (camType === "onenode" || camType === "one_node" || camType === "1node") {
                try {
                    if (typeof AutoOrientType !== "undefined") {
                        camera.autoOrient = AutoOrientType.NO_AUTO_ORIENT;
                    }
                } catch (eOneNode) {}
            } else if (camType === "twonode" || camType === "two_node" || camType === "2node") {
                try {
                    if (typeof AutoOrientType !== "undefined") {
                        camera.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST;
                    }
                } catch (eTwoNode) {}
            }

            var camSummary = layerSummary(camera);
            camSummary.cameraType = (camType === "onenode" || camType === "one_node" || camType === "1node") ? "oneNode" : "twoNode";
            return camSummary;
        });
    }

    function addLight(params) {
        return withUndo("Add Light Layer", function () {
            var comp = findComp(params ? params.compRef : null);
            var name = params && params.name ? String(params.name) : "Light 1";
            var centerPoint = [comp.width / 2, comp.height / 2];
            var light = comp.layers.addLight(name, centerPoint);

            if (params && params.type) {
                var type = String(params.type).toLowerCase();
                if (type === "point") light.lightType = LightType.POINT;
                else if (type === "spot") light.lightType = LightType.SPOT;
                else if (type === "parallel") light.lightType = LightType.PARALLEL;
                else if (type === "ambient") light.lightType = LightType.AMBIENT;
                else throw new Error("Unsupported light type: " + params.type);
            }

            var lightOptions = light.property("ADBE Light Options Group");
            if (lightOptions) {
                if (params && params.color !== undefined) {
                    var colProp = lightOptions.property("ADBE Light Color");
                    if (colProp) colProp.setValue(toColor(params.color));
                }
                if (params && params.intensity !== undefined) {
                    var intProp = lightOptions.property("ADBE Light Intensity");
                    if (intProp) intProp.setValue(Number(params.intensity));
                }
            }

            return layerSummary(light);
        });
    }

    var LAYER_STYLE_KEYS = [
        "dropShadow",
        "innerShadow",
        "outerGlow",
        "innerGlow",
        "bevelEmboss",
        "satin",
        "colorOverlay",
        "gradientOverlay",
        "stroke"
    ];

    var LAYER_STYLE_MATCH_NAMES = {
        "dropShadow": "dropShadow/enabled",
        "innerShadow": "innerShadow/enabled",
        "outerGlow": "outerGlow/enabled",
        "innerGlow": "innerGlow/enabled",
        "bevelEmboss": "bevelEmboss/enabled",
        "satin": "chromeFX/enabled",
        "colorOverlay": "solidFill/enabled",
        "gradientOverlay": "gradientFill/enabled",
        "stroke": "frameFX/enabled"
    };

    var LAYER_STYLE_PROP_ALIASES = {
        "dropShadow": {
            "blendmode": "dropShadow/mode2",
            "color": "dropShadow/color",
            "opacity": "dropShadow/opacity",
            "usegloballight": "dropShadow/useGlobalAngle",
            "angle": "dropShadow/localLightingAngle",
            "distance": "dropShadow/distance",
            "spread": "dropShadow/chokeMatte",
            "choke": "dropShadow/chokeMatte",
            "size": "dropShadow/blur",
            "blur": "dropShadow/blur",
            "noise": "dropShadow/noise",
            "layerknocksout": "dropShadow/layerConceals"
        },
        "innerShadow": {
            "blendmode": "innerShadow/mode2",
            "color": "innerShadow/color",
            "opacity": "innerShadow/opacity",
            "usegloballight": "innerShadow/useGlobalAngle",
            "angle": "innerShadow/localLightingAngle",
            "distance": "innerShadow/distance",
            "choke": "innerShadow/chokeMatte",
            "spread": "innerShadow/chokeMatte",
            "size": "innerShadow/blur",
            "blur": "innerShadow/blur",
            "noise": "innerShadow/noise"
        },
        "outerGlow": {
            "blendmode": "outerGlow/mode2",
            "opacity": "outerGlow/opacity",
            "noise": "outerGlow/noise",
            "colortype": "outerGlow/colorType",
            "color": "outerGlow/color",
            "technique": "outerGlow/glowTechnique",
            "spread": "outerGlow/chokeMatte",
            "choke": "outerGlow/chokeMatte",
            "size": "outerGlow/blur",
            "blur": "outerGlow/blur",
            "range": "outerGlow/inputRange",
            "jitter": "outerGlow/shadingNoise"
        },
        "innerGlow": {
            "blendmode": "innerGlow/mode2",
            "opacity": "innerGlow/opacity",
            "noise": "innerGlow/noise",
            "colortype": "innerGlow/colorType",
            "color": "innerGlow/color",
            "technique": "innerGlow/glowTechnique",
            "source": "innerGlow/glwS",
            "choke": "innerGlow/chokeMatte",
            "spread": "innerGlow/chokeMatte",
            "size": "innerGlow/blur",
            "blur": "innerGlow/blur",
            "range": "innerGlow/inputRange",
            "jitter": "innerGlow/shadingNoise"
        },
        "bevelEmboss": {
            "style": "bevelEmboss/bevelStyle",
            "technique": "bevelEmboss/bevelTechnique",
            "depth": "bevelEmboss/strengthRatio",
            "direction": "bevelEmboss/bevelDirection",
            "size": "bevelEmboss/blur",
            "blur": "bevelEmboss/blur",
            "soften": "bevelEmboss/softness",
            "softness": "bevelEmboss/softness",
            "usegloballight": "bevelEmboss/useGlobalAngle",
            "angle": "bevelEmboss/localLightingAngle",
            "altitude": "bevelEmboss/localLightingAltitude",
            "highlightmode": "bevelEmboss/highlightMode",
            "highlightcolor": "bevelEmboss/highlightColor",
            "highlightopacity": "bevelEmboss/highlightOpacity",
            "shadowmode": "bevelEmboss/shadowMode",
            "shadowcolor": "bevelEmboss/shadowColor",
            "shadowopacity": "bevelEmboss/shadowOpacity"
        },
        "satin": {
            "blendmode": "chromeFX/mode2",
            "color": "chromeFX/color",
            "opacity": "chromeFX/opacity",
            "angle": "chromeFX/localLightingAngle",
            "distance": "chromeFX/distance",
            "size": "chromeFX/blur",
            "blur": "chromeFX/blur",
            "invert": "chromeFX/invert"
        },
        "colorOverlay": {
            "blendmode": "solidFill/mode2",
            "color": "solidFill/color",
            "opacity": "solidFill/opacity"
        },
        "gradientOverlay": {
            "blendmode": "gradientFill/mode2",
            "opacity": "gradientFill/opacity",
            "smoothness": "gradientFill/gradientSmoothness",
            "angle": "gradientFill/angle",
            "type": "gradientFill/type",
            "style": "gradientFill/type",
            "reverse": "gradientFill/reverse",
            "alignwithlayer": "gradientFill/align",
            "scale": "gradientFill/scale",
            "offset": "gradientFill/offset"
        },
        "stroke": {
            "color": "frameFX/color",
            "blendmode": "frameFX/mode2",
            "size": "frameFX/size",
            "opacity": "frameFX/opacity",
            "position": "frameFX/style",
            "style": "frameFX/style"
        }
    };

    function trackMatteTypeToName(tmType) {
        if (typeof TrackMatteType === "undefined" || tmType === undefined || tmType === null) {
            return "NONE";
        }
        if (tmType === TrackMatteType.ALPHA) return "ALPHA";
        if (tmType === TrackMatteType.ALPHA_INVERTED) return "ALPHA_INVERTED";
        if (tmType === TrackMatteType.LUMA) return "LUMA";
        if (tmType === TrackMatteType.LUMA_INVERTED) return "LUMA_INVERTED";
        return "NONE";
    }

    function nameToTrackMatteType(name) {
        var upper = String(name).toUpperCase();
        if (upper === "ALPHA") return TrackMatteType.ALPHA;
        if (upper === "ALPHA_INVERTED") return TrackMatteType.ALPHA_INVERTED;
        if (upper === "LUMA") return TrackMatteType.LUMA;
        if (upper === "LUMA_INVERTED") return TrackMatteType.LUMA_INVERTED;
        if (upper === "NONE") return TrackMatteType.NO_TRACK_MATTE;
        throw new Error("Unsupported track matte type: '" + name + "'. Expected ALPHA, ALPHA_INVERTED, LUMA, LUMA_INVERTED, or NONE.");
    }

    function getTrackMatteInfo(layer) {
        if (!layer || !(layer instanceof AVLayer)) {
            return {
                trackMatteType: "NONE",
                trackMatteLayerIndex: null,
                trackMatteLayerName: null
            };
        }
        var tmName = "NONE";
        try {
            tmName = trackMatteTypeToName(layer.trackMatteType);
        } catch (e) {
            tmName = "NONE";
        }

        var matteIndex = null;
        var matteName = null;
        var foundModern = false;
        try {
            if (typeof layer.trackMatteLayer !== "undefined") {
                foundModern = true;
                if (layer.trackMatteLayer) {
                    matteIndex = layer.trackMatteLayer.index;
                    matteName = layer.trackMatteLayer.name;
                }
            }
        } catch (e2) {}

        // Legacy AE < 23.0 fallback: matte layer is directly above the target layer
        if (!foundModern && tmName !== "NONE") {
            try {
                if (layer.index > 1 && layer.containingComp) {
                    var above = layer.containingComp.layer(layer.index - 1);
                    if (above) {
                        matteIndex = above.index;
                        matteName = above.name;
                    }
                }
            } catch (e3) {}
        }

        return {
            trackMatteType: tmName,
            trackMatteLayerIndex: matteIndex,
            trackMatteLayerName: matteName
        };
    }

    function isStylePresent(styleGroup) {
        if (!styleGroup) return false;
        try {
            return !!styleGroup.canSetEnabled;
        } catch (e) {
            return false;
        }
    }

    function missingLayerStyleError(styleKey, layerName) {
        return new Error(
            "Layer style '" + styleKey + "' is not present on layer '" + layerName +
            "'. After Effects ExtendScript cannot call addProperty() on 'ADBE Layer Styles'; " +
            "apply an .ffx preset containing this style via ae_apply_preset first."
        );
    }

    function isNonScriptablePropType(prop) {
        if (typeof PropertyValueType === "undefined") return false;
        try {
            var pvt = prop.propertyValueType;
            return pvt === PropertyValueType.NO_VALUE || pvt === PropertyValueType.CUSTOM_VALUE;
        } catch (e) {
            return false;
        }
    }

    function readStyleProperties(styleGroup) {
        var props = [];
        if (!styleGroup || styleGroup.numProperties === undefined) return props;
        for (var p = 1; p <= styleGroup.numProperties; p++) {
            var child = styleGroup.property(p);
            if (!child) continue;
            var editable = !isNonScriptablePropType(child);
            var val = null;
            if (editable) {
                try {
                    val = child.value;
                } catch (e) {
                    val = null;
                    editable = false;
                }
            }
            var numKeys = 0;
            try {
                if (typeof child.numKeys === "number") numKeys = child.numKeys;
            } catch (e2) {}
            props.push({
                name: child.name,
                matchName: child.matchName,
                value: val,
                editable: editable,
                numKeys: numKeys
            });
        }
        return props;
    }

    function resolveStyleProperty(styleGroup, styleKey, propKey) {
        var aliases = LAYER_STYLE_PROP_ALIASES[styleKey];
        var lower = String(propKey).toLowerCase();
        var mapped = (aliases && aliases.hasOwnProperty(lower)) ? aliases[lower] : null;
        var found = null;

        if (mapped) {
            try { found = styleGroup.property(mapped); } catch (e) { found = null; }
        }
        if (!found) {
            try { found = styleGroup.property(String(propKey)); } catch (e2) { found = null; }
        }
        if (!found && styleGroup.numProperties !== undefined) {
            for (var p = 1; p <= styleGroup.numProperties; p++) {
                var child = styleGroup.property(p);
                if (!child) continue;
                if (child.name === propKey || child.matchName === propKey ||
                    child.name.toLowerCase() === lower || child.matchName.toLowerCase() === lower) {
                    found = child;
                    break;
                }
            }
        }
        if (!found) {
            var avail = [];
            if (styleGroup.numProperties !== undefined) {
                for (var a = 1; a <= styleGroup.numProperties; a++) {
                    var c = styleGroup.property(a);
                    if (c) avail.push("'" + c.name + "' [" + c.matchName + "]");
                }
            }
            throw new Error("Property '" + propKey + "' not found on layer style '" + styleKey + "'. Available: (" + avail.join(", ") + ")");
        }
        return found;
    }

    function listLayers(params) {
        var comp = findComp(params ? params.compRef : null);
        var layers = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var lyr = comp.layer(i);
            var summary = layerSummary(lyr);
            var tmInfo = getTrackMatteInfo(lyr);
            summary.trackMatteType = tmInfo.trackMatteType;
            summary.trackMatteLayerIndex = tmInfo.trackMatteLayerIndex;
            summary.trackMatteLayerName = tmInfo.trackMatteLayerName;
            layers.push(summary);
        }
        return layers;
    }

    function updateLayer(params) {
        app.beginUndoGroup("AE Bridge: ae_update_layer");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for updateLayer.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            // Pre-validate all parameters before mutating AE state
            var isAV = (layer instanceof AVLayer);
            if (params.motionBlur !== undefined && !isAV) {
                throw new Error("motionBlur is only supported on AVLayer layers (layer '" + layer.name + "' is not an AVLayer).");
            }
            if (params.guideLayer !== undefined && !isAV) {
                throw new Error("guideLayer is only supported on AVLayer layers (layer '" + layer.name + "' is not an AVLayer).");
            }
            if (params.collapseTransformation !== undefined) {
                if (!isAV) {
                    throw new Error("collapseTransformation is only supported on AVLayer layers (layer '" + layer.name + "' is not an AVLayer).");
                }
                if (typeof layer.canSetCollapseTransformation !== "undefined" && !layer.canSetCollapseTransformation) {
                    throw new Error("collapseTransformation cannot be modified on layer '" + layer.name + "' (canSetCollapseTransformation is false).");
                }
            }
            if (params.adjustmentLayer !== undefined && !isAV) {
                throw new Error("adjustmentLayer is only supported on AVLayer layers (layer '" + layer.name + "' is not an AVLayer).");
            }
            if (params.audioEnabled !== undefined && !isAV) {
                throw new Error("audioEnabled is only supported on AVLayer layers (layer '" + layer.name + "' is not an AVLayer).");
            }

            var hasParentParam = (params.parent !== undefined) || (params.parentLayerRef !== undefined);
            var targetParentRef = (params.parent !== undefined) ? params.parent : params.parentLayerRef;
            var useJump = (params.parentWithJump === true);
            var resolvedParent = null;
            if (hasParentParam && targetParentRef !== null) {
                resolvedParent = findLayer(comp, targetParentRef);
                if (useJump && typeof layer.setParentWithJump !== "function") {
                    throw new Error("setParentWithJump is not available on layer '" + layer.name + "'.");
                }
            }

            var resolvedBlendMode = null;
            if (params.blendMode !== undefined && isAV) {
                var bmKey = String(params.blendMode).toLowerCase().replace(/[\s_-]/g, "");
                if (BLEND_MODES.hasOwnProperty(bmKey)) {
                    resolvedBlendMode = BLEND_MODES[bmKey];
                } else {
                    throw new Error("Unknown blending mode: " + params.blendMode);
                }
            }

            var wasLocked = layer.locked;
            if (wasLocked && params.locked !== true) {
                layer.locked = false;
            }

            if (params.name !== undefined) layer.name = String(params.name);
            if (params.enabled !== undefined) layer.enabled = !!params.enabled;
            if (params.solo !== undefined) layer.solo = !!params.solo;
            if (params.shy !== undefined) layer.shy = !!params.shy;
            if (params.label !== undefined) layer.label = Number(params.label);

            if (params.threeD !== undefined) {
                try {
                    layer.threeDLayer = !!params.threeD;
                } catch (e) {}
            }

            if (params.autoOrient !== undefined && typeof AutoOrientType !== "undefined") {
                var aoKey = String(params.autoOrient).toLowerCase().replace(/[\s_-]/g, "");
                if (aoKey === "off" || aoKey === "none" || aoKey === "noautoorient") {
                    layer.autoOrient = AutoOrientType.NO_AUTO_ORIENT;
                } else if (aoKey === "alongpath") {
                    layer.autoOrient = AutoOrientType.ALONG_PATH;
                } else if (aoKey === "towardscamera" || aoKey === "camera" || aoKey === "pointofinterest") {
                    layer.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST;
                } else {
                    throw new Error("Invalid autoOrient value: '" + params.autoOrient + "'. Expected 'off', 'alongPath', or 'towardsCamera'.");
                }
            }

            if (params.motionBlur !== undefined) layer.motionBlur = !!params.motionBlur;
            if (params.guideLayer !== undefined) layer.guideLayer = !!params.guideLayer;
            if (params.collapseTransformation !== undefined) layer.collapseTransformation = !!params.collapseTransformation;
            if (params.adjustmentLayer !== undefined) layer.adjustmentLayer = !!params.adjustmentLayer;
            if (params.audioEnabled !== undefined) layer.audioEnabled = !!params.audioEnabled;

            if (params.startTime !== undefined) layer.startTime = Number(params.startTime);
            if (params.inPoint !== undefined) layer.inPoint = Number(params.inPoint);
            if (params.outPoint !== undefined) layer.outPoint = Number(params.outPoint);

            if (hasParentParam) {
                if (targetParentRef === null) {
                    if (useJump && typeof layer.setParentWithJump === "function") {
                        layer.setParentWithJump(null);
                    } else {
                        layer.parent = null;
                    }
                } else if (useJump) {
                    layer.setParentWithJump(resolvedParent);
                } else {
                    layer.parent = resolvedParent;
                }
            }

            if (resolvedBlendMode !== null) {
                layer.blendingMode = resolvedBlendMode;
            }

            if (params.locked !== undefined) {
                layer.locked = !!params.locked;
            } else if (wasLocked) {
                layer.locked = true;
            }

            var result = layerSummary(layer);
            if (isAV) {
                result.motionBlur = !!layer.motionBlur;
                result.guideLayer = !!layer.guideLayer;
                result.collapseTransformation = !!layer.collapseTransformation;
                result.adjustmentLayer = !!layer.adjustmentLayer;
                result.audioEnabled = !!layer.audioEnabled;
            }
            return result;
        } finally {
            app.endUndoGroup();
        }
    }

    function setTransform(params) {
        return withUndo("Set Transform", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for setTransform.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var transformGroup = layer.property("ADBE Transform Group");

            if (params.anchorPoint !== undefined) {
                var apProp = transformGroup.property("ADBE Anchor Point");
                if (apProp) apProp.setValue(params.anchorPoint);
            }

            if (params.position !== undefined) {
                var posProp = transformGroup.property("ADBE Position");
                if (posProp) {
                    if (posProp.dimensionsSeparated) {
                        var posX = transformGroup.property("ADBE Position_0");
                        var posY = transformGroup.property("ADBE Position_1");
                        if (posX && params.position[0] !== undefined) posX.setValue(Number(params.position[0]));
                        if (posY && params.position[1] !== undefined) posY.setValue(Number(params.position[1]));
                        var is3DLayer = false;
                        try { is3DLayer = !!layer.threeDLayer; } catch (e) {}
                        if (is3DLayer && params.position[2] !== undefined) {
                            var posZ = transformGroup.property("ADBE Position_2");
                            if (posZ) posZ.setValue(Number(params.position[2]));
                        }
                    } else {
                        posProp.setValue(params.position);
                    }
                }
            }

            if (params.scale !== undefined) {
                var scaleProp = transformGroup.property("ADBE Scale");
                if (scaleProp) {
                    var sVal = params.scale;
                    if (typeof sVal === "number") {
                        sVal = [sVal, sVal, 100];
                    } else if (sVal instanceof Array && sVal.length === 2) {
                        sVal = [Number(sVal[0]), Number(sVal[1]), 100];
                    }
                    scaleProp.setValue(sVal);
                }
            }

            if (params.opacity !== undefined) {
                var opProp = transformGroup.property("ADBE Opacity");
                if (opProp) opProp.setValue(Number(params.opacity));
            }

            var is3D = false;
            try { is3D = !!layer.threeDLayer; } catch (e) {}

            if (is3D) {
                if (params.orientation !== undefined) {
                    var orientProp = transformGroup.property("ADBE Orientation");
                    if (orientProp) orientProp.setValue(params.orientation);
                }
                if (params.rotationX !== undefined) {
                    var rotX = transformGroup.property("ADBE Rotate X");
                    if (rotX) rotX.setValue(Number(params.rotationX));
                }
                if (params.rotationY !== undefined) {
                    var rotY = transformGroup.property("ADBE Rotate Y");
                    if (rotY) rotY.setValue(Number(params.rotationY));
                }
                if (params.rotationZ !== undefined) {
                    var rotZ = transformGroup.property("ADBE Rotate Z");
                    if (rotZ) rotZ.setValue(Number(params.rotationZ));
                }
                if (params.rotation !== undefined) {
                    var rotZAlt = transformGroup.property("ADBE Rotate Z");
                    if (rotZAlt) rotZAlt.setValue(Number(params.rotation));
                }
            } else {
                if (params.rotation !== undefined) {
                    var rot2D = transformGroup.property("ADBE Rotate Z");
                    if (rot2D) rot2D.setValue(Number(params.rotation));
                }
            }

            return layerSummary(layer);
        });
    }

    function duplicateLayer(params) {
        return withUndo("Duplicate Layer", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for duplicateLayer.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var dup = layer.duplicate();
            return layerSummary(dup);
        });
    }

    function deleteLayer(params) {
        return withUndo("Delete Layer", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for deleteLayer.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var deletedInfo = {
                index: layer.index,
                name: layer.name
            };
            layer.remove();
            return {
                deleted: true,
                layer: deletedInfo
            };
        });
    }

    function reorderLayer(params) {
        return withUndo("Reorder Layer", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for reorderLayer.");
            }
            if (params.newIndex === undefined) {
                throw new Error("newIndex is required for reorderLayer.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var target = Number(params.newIndex);

            if (target <= 1) {
                layer.moveToBeginning();
            } else if (target >= comp.numLayers) {
                layer.moveToEnd();
            } else {
                if (target < layer.index) {
                    layer.moveBefore(comp.layer(target));
                } else if (target > layer.index) {
                    layer.moveAfter(comp.layer(target));
                }
            }
            return layerSummary(layer);
        });
    }

    function setTrackMatte(params) {
        app.beginUndoGroup("AE Bridge: ae_set_track_matte");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_set_track_matte.");
            }
            if (!params.matteType) {
                throw new Error("matteType is required for ae_set_track_matte.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            if (!(layer instanceof AVLayer)) {
                throw new Error("Track matte can only be set on an AVLayer (layer '" + layer.name + "' is not an AVLayer).");
            }
            if (layer.locked) {
                throw new Error("Cannot modify track matte on locked layer '" + layer.name + "'.");
            }

            var matteTypeUpper = String(params.matteType).toUpperCase();
            var tmEnum = nameToTrackMatteType(matteTypeUpper);
            var hasModernApi = (typeof layer.setTrackMatte === "function");

            if (matteTypeUpper === "NONE") {
                if (typeof layer.removeTrackMatte === "function") {
                    layer.removeTrackMatte();
                } else {
                    layer.trackMatteType = TrackMatteType.NO_TRACK_MATTE;
                }
            } else if (hasModernApi) {
                var matteLayer = null;
                if (params.matteLayerRef !== undefined && params.matteLayerRef !== null) {
                    matteLayer = findLayer(comp, params.matteLayerRef);
                } else {
                    if (layer.index <= 1) {
                        throw new Error("Cannot apply track matte without matteLayerRef: target layer '" + layer.name + "' is at index 1 with no layer directly above it.");
                    }
                    matteLayer = comp.layer(layer.index - 1);
                }
                if (matteLayer.index === layer.index) {
                    throw new Error("Cannot use layer '" + layer.name + "' as its own track matte.");
                }
                if (!(matteLayer instanceof AVLayer)) {
                    throw new Error("Track matte source layer '" + matteLayer.name + "' must be an AVLayer.");
                }
                layer.setTrackMatte(matteLayer, tmEnum);
            } else {
                // Legacy AE < 23.0: only adjacent layer directly above is supported
                if (params.matteLayerRef !== undefined && params.matteLayerRef !== null) {
                    var reqMatte = findLayer(comp, params.matteLayerRef);
                    if (reqMatte.index !== (layer.index - 1)) {
                        var aeVer = (typeof app !== "undefined" && app.version) ? String(app.version) : "unknown";
                        throw new Error("unsupported in AE " + aeVer + ": arbitrary track matte layer selection requires AE 23.0+");
                    }
                    if (!(reqMatte instanceof AVLayer)) {
                        throw new Error("Track matte source layer '" + reqMatte.name + "' must be an AVLayer.");
                    }
                } else if (layer.index <= 1) {
                    throw new Error("Cannot apply legacy track matte: target layer '" + layer.name + "' is at index 1 with no layer directly above it.");
                }
                layer.trackMatteType = tmEnum;
            }

            var tmInfo = getTrackMatteInfo(layer);
            var tmChecks = [
                {
                    field: "trackMatteType",
                    expected: matteTypeUpper,
                    actual: tmInfo.trackMatteType,
                    reason: "Track matte type did not match requested value after assignment."
                }
            ];
            if (matteTypeUpper !== "NONE" && hasModernApi && matteLayer) {
                tmChecks.push({
                    field: "trackMatteLayerIndex",
                    expected: matteLayer.index,
                    actual: tmInfo.trackMatteLayerIndex,
                    reason: "Track matte source layer did not bind to the requested layer."
                });
            }
            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                trackMatteType: tmInfo.trackMatteType,
                trackMatteLayerIndex: tmInfo.trackMatteLayerIndex,
                trackMatteLayerName: tmInfo.trackMatteLayerName,
                usedSelectableApi: hasModernApi,
                verified: buildVerificationBlock(tmChecks)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    function getLayerStyles(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_get_layer_styles.");
        }
        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var stylesRoot = null;
        try {
            stylesRoot = layer.property("ADBE Layer Styles");
        } catch (e) {
            stylesRoot = null;
        }
        var rootEnabled = (stylesRoot && isStylePresent(stylesRoot)) ? !!stylesRoot.enabled : false;

        if (params.style !== undefined && params.style !== null) {
            var styleKey = String(params.style);
            if (!LAYER_STYLE_MATCH_NAMES.hasOwnProperty(styleKey)) {
                throw new Error("Unknown layer style '" + styleKey + "'. Supported styles: " + LAYER_STYLE_KEYS.join(", ") + ".");
            }
            var targetGroup = stylesRoot ? stylesRoot.property(LAYER_STYLE_MATCH_NAMES[styleKey]) : null;
            if (!isStylePresent(targetGroup)) {
                throw missingLayerStyleError(styleKey, layer.name);
            }
            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                layerStylesEnabled: rootEnabled,
                style: {
                    style: styleKey,
                    name: targetGroup.name,
                    matchName: targetGroup.matchName,
                    enabled: !!targetGroup.enabled,
                    properties: readStyleProperties(targetGroup)
                }
            };
        }

        var presentStyles = [];
        if (stylesRoot) {
            for (var i = 0; i < LAYER_STYLE_KEYS.length; i++) {
                var key = LAYER_STYLE_KEYS[i];
                var grp = null;
                try {
                    grp = stylesRoot.property(LAYER_STYLE_MATCH_NAMES[key]);
                } catch (e2) {
                    grp = null;
                }
                if (isStylePresent(grp)) {
                    presentStyles.push({
                        style: key,
                        name: grp.name,
                        matchName: grp.matchName,
                        enabled: !!grp.enabled,
                        properties: readStyleProperties(grp)
                    });
                }
            }
        }

        return {
            compId: comp.id,
            compName: comp.name,
            layerIndex: layer.index,
            layerName: layer.name,
            hasLayerStyles: presentStyles.length > 0,
            layerStylesEnabled: rootEnabled,
            styles: presentStyles
        };
    }

    function setLayerStyle(params) {
        app.beginUndoGroup("AE Bridge: ae_set_layer_style");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_set_layer_style.");
            }
            if (!params.style) {
                throw new Error("style is required for ae_set_layer_style.");
            }
            var styleKey = String(params.style);
            if (!LAYER_STYLE_MATCH_NAMES.hasOwnProperty(styleKey)) {
                throw new Error("Unknown layer style '" + styleKey + "'. Supported styles: " + LAYER_STYLE_KEYS.join(", ") + ".");
            }

            var propCount = 0;
            if (params.properties && typeof params.properties === "object") {
                for (var ck in params.properties) {
                    if (params.properties.hasOwnProperty(ck)) {
                        propCount++;
                    }
                }
            }
            if (params.enabled === undefined && propCount === 0) {
                throw new Error("Validation error: ae_set_layer_style requires at least 'enabled' or a non-empty 'properties' map.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            if (layer.locked) {
                throw new Error("Cannot modify layer style on locked layer '" + layer.name + "'.");
            }

            var stylesRoot = null;
            try {
                stylesRoot = layer.property("ADBE Layer Styles");
            } catch (e) {
                stylesRoot = null;
            }
            var styleGroup = stylesRoot ? stylesRoot.property(LAYER_STYLE_MATCH_NAMES[styleKey]) : null;
            if (!isStylePresent(styleGroup)) {
                throw missingLayerStyleError(styleKey, layer.name);
            }

            // Pre-resolve and validate all properties before mutating AE state
            var resolvedOps = [];
            if (propCount > 0) {
                for (var propKey in params.properties) {
                    if (!params.properties.hasOwnProperty(propKey)) continue;
                    var rawVal = params.properties[propKey];
                    var targetProp = resolveStyleProperty(styleGroup, styleKey, propKey);

                    if (isNonScriptablePropType(targetProp)) {
                        throw new Error("Property '" + targetProp.name + "' [" + targetProp.matchName + "] has a custom/non-scriptable PropertyValueType and cannot be set directly via ExtendScript.");
                    }

                    var valToSet = rawVal;
                    if (typeof PropertyValueType !== "undefined" && targetProp.propertyValueType === PropertyValueType.COLOR) {
                        var rgb = toColor(rawVal);
                        if (rawVal instanceof Array && rawVal.length >= 4) {
                            var alpha = Number(rawVal[3]);
                            if (alpha > 1.0) alpha /= 255.0;
                            alpha = Math.max(0, Math.min(1, alpha));
                            valToSet = [rgb[0], rgb[1], rgb[2], alpha];
                        } else {
                            valToSet = rgb;
                        }
                    }

                    resolvedOps.push({
                        key: propKey,
                        prop: targetProp,
                        value: valToSet
                    });
                }
            }

            if (params.enabled !== undefined) {
                styleGroup.enabled = !!params.enabled;
            }

            var updatedProperties = [];
            for (var r = 0; r < resolvedOps.length; r++) {
                var op = resolvedOps[r];
                op.prop.setValue(op.value);
                var resultingVal = null;
                try { resultingVal = op.prop.value; } catch (eVal) {}
                updatedProperties.push({
                    key: op.key,
                    name: op.prop.name,
                    matchName: op.prop.matchName,
                    value: resultingVal
                });
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                style: styleKey,
                name: styleGroup.name,
                matchName: styleGroup.matchName,
                enabled: !!styleGroup.enabled,
                updatedProperties: updatedProperties,
                properties: readStyleProperties(styleGroup)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // Register handlers on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_add_solid = addSolid;
    h.addSolid = addSolid;
    h.ae_add_null = addNull;
    h.addNull = addNull;
    h.ae_add_text = addText;
    h.addText = addText;
    h.ae_add_shape = addShape;
    h.addShape = addShape;
    h.ae_add_camera = addCamera;
    h.addCamera = addCamera;
    h.ae_add_light = addLight;
    h.addLight = addLight;
    h.ae_list_layers = listLayers;
    h.listLayers = listLayers;
    h.ae_update_layer = updateLayer;
    h.updateLayer = updateLayer;
    h.ae_set_transform = setTransform;
    h.setTransform = setTransform;
    h.ae_duplicate_layer = duplicateLayer;
    h.duplicateLayer = duplicateLayer;
    h.ae_delete_layer = deleteLayer;
    h.deleteLayer = deleteLayer;
    h.ae_reorder_layer = reorderLayer;
    h.reorderLayer = reorderLayer;
    h.ae_set_track_matte = setTrackMatte;
    h.setTrackMatte = setTrackMatte;
    h.ae_get_layer_styles = getLayerStyles;
    h.getLayerStyles = getLayerStyles;
    h.ae_set_layer_style = setLayerStyle;
    h.setLayerStyle = setLayerStyle;
})();
