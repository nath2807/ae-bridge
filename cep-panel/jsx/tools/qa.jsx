// Visual QA, Geometry Inspection, and Timeline Analysis Tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading qa.jsx");
    }

    function getLayerType(layer) {
        if (typeof $.global.getLayerType === "function") return $.global.getLayerType(layer);
        if (layer instanceof CameraLayer) return "camera";
        if (layer instanceof LightLayer) return "light";
        if (layer instanceof ShapeLayer) return "shape";
        if (layer instanceof TextLayer) return "text";
        if (layer instanceof AVLayer) {
            if (layer.nullLayer) return "null";
            if (layer.adjustmentLayer) return "adjustment";
            if (layer.source) {
                if (layer.source instanceof CompItem) return "precomp";
                if (layer.source instanceof FootageItem) {
                    if (layer.source.mainSource && layer.source.mainSource instanceof SolidSource) {
                        return "solid";
                    }
                    return "footage";
                }
            }
            return "footage";
        }
        return "footage";
    }

    function isLayer3D(layer) {
        if (typeof $.global.isLayer3D === "function") return $.global.isLayer3D(layer);
        if (layer instanceof CameraLayer || layer instanceof LightLayer) return true;
        try { return !!layer.threeDLayer; } catch (e) { return false; }
    }

    // Helper: calculate 2D comp-space coordinate for a local [x, y] point
    function transformPointToComp2D(pt, layer, time) {
        var curr = layer;
        var p = [pt[0], pt[1]];

        while (curr) {
            try {
                var xform = curr.property("Transform");
                var anchor = [0, 0];
                var pos = [0, 0];
                var scale = [100, 100];
                var rot = 0;

                if (xform) {
                    try { anchor = xform.property("Anchor Point").valueAtTime(time, false); } catch (eA) {}
                    try { pos = xform.property("Position").valueAtTime(time, false); } catch (eP) {}
                    try { scale = xform.property("Scale").valueAtTime(time, false); } catch (eS) {}
                    try { rot = xform.property("Rotation").valueAtTime(time, false); } catch (eR) {}
                }

                // 1. Subtract anchor point
                var ax = anchor[0] !== undefined ? anchor[0] : 0;
                var ay = anchor[1] !== undefined ? anchor[1] : 0;
                var x1 = p[0] - ax;
                var y1 = p[1] - ay;

                // 2. Scale
                var sx = (scale[0] !== undefined ? scale[0] : 100) / 100.0;
                var sy = (scale[1] !== undefined ? scale[1] : 100) / 100.0;
                var x2 = x1 * sx;
                var y2 = y1 * sy;

                // 3. Rotation (degrees)
                var rad = (rot || 0) * (Math.PI / 180.0);
                var cosR = Math.cos(rad);
                var sinR = Math.sin(rad);
                var x3 = x2 * cosR - y2 * sinR;
                var y3 = x2 * sinR + y2 * cosR;

                // 4. Translate by position
                var px = pos[0] !== undefined ? pos[0] : 0;
                var py = pos[1] !== undefined ? pos[1] : 0;
                p[0] = x3 + px;
                p[1] = y3 + py;

                curr = curr.parent;
            } catch (eWalk) {
                break;
            }
        }
        return p;
    }

    // Compute bounding box in comp space for a layer at a given time
    function computeLayerBounds(comp, layer, time) {
        var is3D = isLayer3D(layer);

        if (layer instanceof CameraLayer || layer instanceof LightLayer) {
            return null;
        }

        if (is3D) {
            var pos3D = [comp.width / 2, comp.height / 2, 0];
            var scale3D = [100, 100, 100];
            try { pos3D = layer.property("Transform").property("Position").valueAtTime(time, false); } catch (eP) {}
            try { scale3D = layer.property("Transform").property("Scale").valueAtTime(time, false); } catch (eS) {}

            var lW = (layer.width || 200) * (Math.abs(scale3D[0] !== undefined ? scale3D[0] : 100) / 100.0);
            var lH = (layer.height || 200) * (Math.abs(scale3D[1] !== undefined ? scale3D[1] : 100) / 100.0);
            var cX = pos3D[0] !== undefined ? pos3D[0] : comp.width / 2;
            var cY = pos3D[1] !== undefined ? pos3D[1] : comp.height / 2;

            return {
                left: cX - lW / 2,
                top: cY - lH / 2,
                right: cX + lW / 2,
                bottom: cY + lH / 2,
                width: lW,
                height: lH,
                is3D: true,
                approximate: true
            };
        }

        // 2D layer
        var rect = null;
        try {
            if (typeof layer.sourceRectAtTime === "function") {
                rect = layer.sourceRectAtTime(time, false);
            }
        } catch (eRect) {}

        if (!rect || (rect.width === 0 && rect.height === 0)) {
            var rawW = layer.width || comp.width;
            var rawH = layer.height || comp.height;
            rect = { top: 0, left: 0, width: rawW, height: rawH };
        }

        var c1 = transformPointToComp2D([rect.left, rect.top], layer, time);
        var c2 = transformPointToComp2D([rect.left + rect.width, rect.top], layer, time);
        var c3 = transformPointToComp2D([rect.left + rect.width, rect.top + rect.height], layer, time);
        var c4 = transformPointToComp2D([rect.left, rect.top + rect.height], layer, time);

        var minX = Math.min(c1[0], c2[0], c3[0], c4[0]);
        var maxX = Math.max(c1[0], c2[0], c3[0], c4[0]);
        var minY = Math.min(c1[1], c2[1], c3[1], c4[1]);
        var maxY = Math.max(c1[1], c2[1], c3[1], c4[1]);

        return {
            left: minX,
            top: minY,
            right: maxX,
            bottom: maxY,
            width: Math.max(0, maxX - minX),
            height: Math.max(0, maxY - minY),
            is3D: false,
            approximate: false
        };
    }

    // Helper: walk entire property tree, tracking path segments
    function walkProperties(container, onProperty, parentPath) {
        if (!container || container.numProperties === undefined) return;
        var basePath = parentPath || [];
        for (var i = 1; i <= container.numProperties; i++) {
            var prop = null;
            try {
                prop = container.property(i);
            } catch (e) {
                continue;
            }
            if (!prop) continue;

            var segName = prop.name ? String(prop.name) : ("Property " + i);
            var currentPath = basePath.concat([segName]);

            if (prop.propertyType === PropertyType.PROPERTY) {
                onProperty(prop, currentPath);
            } else if (prop.propertyType === PropertyType.INDEXED_GROUP || prop.propertyType === PropertyType.NAMED_GROUP) {
                walkProperties(prop, onProperty, currentPath);
            }
        }
    }

    // Helper: bounded expression snippet for structured lint output
    function makeExpressionSnippet(exprText, maxLen) {
        if (!exprText) return "";
        var normalized = String(exprText).replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/^\s+|\s+$/g, "");
        var limit = maxLen || 200;
        if (normalized.length > limit) {
            return normalized.substring(0, limit) + "...";
        }
        return normalized;
    }

    // Helper: AE 24.0+ missing/substituted fonts check (gracefully skipped on older AE versions)
    function inspectMissingFonts(addIssue) {
        var supported = false;
        var missingFonts = [];
        try {
            if (
                typeof app !== "undefined" &&
                app &&
                typeof app.fonts !== "undefined" &&
                app.fonts !== null &&
                typeof app.fonts.missingOrSubstitutedFonts !== "undefined" &&
                app.fonts.missingOrSubstitutedFonts !== null
            ) {
                supported = true;
                var list = app.fonts.missingOrSubstitutedFonts;
                if (list && typeof list.length === "number") {
                    for (var fi = 0; fi < list.length; fi++) {
                        var fObj = list[fi];
                        if (!fObj) continue;
                        var psName = "";
                        var famName = "";
                        var styleName = "";
                        var fullName = "";
                        var isSub = false;
                        try { psName = fObj.postScriptName ? String(fObj.postScriptName) : ""; } catch (e1) {}
                        try { famName = fObj.familyName ? String(fObj.familyName) : ""; } catch (e2) {}
                        try { styleName = fObj.styleName ? String(fObj.styleName) : ""; } catch (e3) {}
                        try { fullName = fObj.fullName ? String(fObj.fullName) : ""; } catch (e4) {}
                        try { isSub = !!fObj.isSubstitute; } catch (e5) {}

                        var displayName = fullName || (famName ? (famName + (styleName ? " " + styleName : "")) : psName) || "Unknown Font";
                        missingFonts.push({
                            postScriptName: psName,
                            familyName: famName,
                            styleName: styleName,
                            fullName: displayName,
                            isSubstitute: isSub
                        });

                        var statusLabel = isSub ? "substituted" : "missing";
                        addIssue(
                            "warning",
                            "font",
                            "Font '" + displayName + "'" + (psName ? " (" + psName + ")" : "") + " is " + statusLabel + " in the project.",
                            "Install or sync the font via Adobe Fonts / system fonts, or replace it in affected text layers."
                        );
                    }
                }
            }
        } catch (eFonts) {
            supported = false;
            missingFonts = [];
        }
        return {
            fontsCheckSupported: supported,
            missingFonts: missingFonts
        };
    }

    // Helper: comp delivery spec checks (pixelAspect, resolutionFactor, optional expectedFps/expectedResolution)
    function inspectDeliverySpec(comp, params, addIssue) {
        var pixelAspect = (typeof comp.pixelAspect === "number" && !isNaN(comp.pixelAspect)) ? comp.pixelAspect : 1;
        var resFactor = [1, 1];
        if (comp.resolutionFactor && typeof comp.resolutionFactor.length === "number" && comp.resolutionFactor.length >= 2) {
            resFactor = [Number(comp.resolutionFactor[0]), Number(comp.resolutionFactor[1])];
        }
        var frameRate = (typeof comp.frameRate === "number" && !isNaN(comp.frameRate)) ? comp.frameRate : null;

        if (Math.abs(pixelAspect - 1) > 0.001) {
            addIssue(
                "warning",
                "delivery",
                "Composition '" + comp.name + "' uses non-square pixel aspect ratio (" + pixelAspect + ").",
                "Set composition pixelAspect to 1.0 (Square Pixels) unless anamorphic delivery is explicitly required."
            );
        }

        if (resFactor[0] !== 1 || resFactor[1] !== 1) {
            addIssue(
                "warning",
                "delivery",
                "Composition '" + comp.name + "' resolutionFactor is [" + resFactor[0] + ", " + resFactor[1] + "] (non-full resolution).",
                "Set composition resolutionFactor to [1, 1] (Full) before final render/delivery."
            );
        }

        var expectedFps = (params && params.expectedFps !== undefined && params.expectedFps !== null)
            ? Number(params.expectedFps)
            : null;
        if (expectedFps !== null && !isNaN(expectedFps) && frameRate !== null) {
            if (Math.abs(frameRate - expectedFps) > 0.01) {
                addIssue(
                    "error",
                    "delivery",
                    "Composition frame rate (" + frameRate + " fps) does not match expectedFps (" + expectedFps + " fps).",
                    "Update composition frameRate to " + expectedFps + " fps."
                );
            }
        }

        var expectedResolution = null;
        if (params && params.expectedResolution && typeof params.expectedResolution.length === "number" && params.expectedResolution.length === 2) {
            var expW = Number(params.expectedResolution[0]);
            var expH = Number(params.expectedResolution[1]);
            expectedResolution = [expW, expH];
            if (comp.width !== expW || comp.height !== expH) {
                addIssue(
                    "error",
                    "delivery",
                    "Composition resolution (" + comp.width + "x" + comp.height + ") does not match expectedResolution (" + expW + "x" + expH + ").",
                    "Resize composition to " + expW + "x" + expH + " to match delivery spec."
                );
            }
        }

        var spec = {
            width: comp.width,
            height: comp.height,
            frameRate: frameRate,
            pixelAspect: pixelAspect,
            resolutionFactor: resFactor
        };
        if (expectedFps !== null && !isNaN(expectedFps)) {
            spec.expectedFps = expectedFps;
        }
        if (expectedResolution !== null) {
            spec.expectedResolution = expectedResolution;
        }
        return spec;
    }

    // Relative luminance calculation for contrast check
    function channelLuminance(val) {
        return val <= 0.04045 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
    }

    function calculateLuminance(rgb) {
        if (!rgb || rgb.length < 3) return 0.5;
        return 0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
    }

    function calculateContrastRatio(rgb1, rgb2) {
        var lum1 = calculateLuminance(rgb1);
        var lum2 = calculateLuminance(rgb2);
        var lighter = Math.max(lum1, lum2);
        var darker = Math.min(lum1, lum2);
        return (lighter + 0.05) / (darker + 0.05);
    }

    // 1. ae_get_layer_bounds
    function getLayerBounds(params) {
        var comp = findComp(params ? params.compRef : null);
        var time = (params && params.time !== undefined && !isNaN(Number(params.time)))
            ? Number(params.time)
            : comp.time;
        time = Math.max(0, Math.min(comp.duration, time));

        var results = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var isVisible = !!layer.enabled && time >= layer.inPoint && time <= layer.outPoint;

            var opacity = 100;
            try {
                var opProp = layer.property("Transform").property("Opacity");
                if (opProp) {
                    opacity = typeof opProp.valueAtTime === "function" ? opProp.valueAtTime(time, false) : opProp.value;
                }
            } catch (eOp) {}

            var bounds = null;
            if (isVisible) {
                bounds = computeLayerBounds(comp, layer, time);
            }

            results.push({
                layerIndex: layer.index,
                layerName: layer.name,
                layerType: getLayerType(layer),
                is3D: isLayer3D(layer),
                inPoint: layer.inPoint,
                outPoint: layer.outPoint,
                visible: isVisible,
                opacity: opacity,
                bounds: bounds
            });
        }

        return {
            compName: comp.name,
            compId: comp.id,
            compWidth: comp.width,
            compHeight: comp.height,
            time: time,
            layers: results
        };
    }

    // 2. ae_qa_check
    function runQaCheck(params) {
        var comp = findComp(params ? params.compRef : null);
        var issues = [];

        function addIssue(severity, category, message, fix, layer, extra) {
            var item = {
                severity: severity, // "error" | "warning" | "info"
                category: category, // "composition" | "delivery" | "font" | "asset" | "expression" | "layout" | "timing" | "text" | "effect" | "visibility"
                layerIndex: layer ? layer.index : undefined,
                layerName: layer ? layer.name : undefined,
                message: message,
                fix: fix
            };
            if (extra) {
                for (var k in extra) {
                    if (extra.hasOwnProperty(k)) {
                        item[k] = extra[k];
                    }
                }
            }
            issues.push(item);
        }

        var titleSafeLeft = comp.width * 0.1;
        var titleSafeRight = comp.width * 0.9;
        var titleSafeTop = comp.height * 0.1;
        var titleSafeBottom = comp.height * 0.9;

        var actionSafeLeft = comp.width * 0.05;
        var actionSafeRight = comp.width * 0.95;
        var actionSafeTop = comp.height * 0.05;
        var actionSafeBottom = comp.height * 0.95;

        var safeZones = {
            titleSafe: {
                insetPercent: 10,
                left: titleSafeLeft,
                right: titleSafeRight,
                top: titleSafeTop,
                bottom: titleSafeBottom
            },
            actionSafe: {
                insetPercent: 5,
                left: actionSafeLeft,
                right: actionSafeRight,
                top: actionSafeTop,
                bottom: actionSafeBottom
            }
        };

        // Check 0a: Comp delivery spec checks (pixelAspect, resolutionFactor, optional expectedFps/expectedResolution)
        var deliverySpec = inspectDeliverySpec(comp, params, addIssue);

        // Check 0b: AE 24.0+ missing/substituted fonts check
        var fontAudit = inspectMissingFonts(addIssue);

        // Check 1: Empty Comp
        if (comp.numLayers === 0) {
            addIssue("error", "composition", "Composition '" + comp.name + "' has no layers (empty composition).", "Add visual or audio layers to the composition.");
            var emptyErr = 0;
            var emptyWarn = 0;
            var emptyInfo = 0;
            for (var ei = 0; ei < issues.length; ei++) {
                if (issues[ei].severity === "error") emptyErr++;
                else if (issues[ei].severity === "warning") emptyWarn++;
                else emptyInfo++;
            }
            return {
                compName: comp.name,
                compId: comp.id,
                duration: comp.duration,
                width: comp.width,
                height: comp.height,
                frameRate: deliverySpec.frameRate,
                pixelAspect: deliverySpec.pixelAspect,
                resolutionFactor: deliverySpec.resolutionFactor,
                fontsCheckSupported: fontAudit.fontsCheckSupported,
                missingFonts: fontAudit.missingFonts,
                safeZones: safeZones,
                deliverySpec: deliverySpec,
                sampleTimes: [],
                stats: { errors: emptyErr, warnings: emptyWarn, info: emptyInfo, total: issues.length },
                issues: issues
            };
        }

        // Determine sample times
        var sampleTimes = [];
        if (params && params.checkTimes && params.checkTimes.length) {
            for (var st = 0; st < params.checkTimes.length; st++) {
                sampleTimes.push(Number(params.checkTimes[st]));
            }
        } else {
            var numSamples = (params && params.checkTimes && typeof params.checkTimes === "number")
                ? Math.max(2, Math.min(20, Math.floor(params.checkTimes)))
                : 5;
            for (var s = 0; s < numSamples; s++) {
                var tSample = (s / (numSamples - 1)) * Math.max(0, comp.duration - comp.frameDuration);
                sampleTimes.push(Number(tSample.toFixed(3)));
            }
        }

        var hasEarlyMotion = false;

        // Iterate over layers
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var lType = getLayerType(layer);

            // Check 2: Missing Footage
            if (layer.source && layer.source.footageMissing) {
                var assetName = layer.source.file ? layer.source.file.name : (layer.source.name || "unnamed");
                addIssue("error", "asset", "Footage file is missing for layer '" + layer.name + "' (" + assetName + ").", "Relink or replace the missing file.", layer);
            }

            // Check 3: Layers outside composition duration
            if (layer.inPoint >= comp.duration || layer.outPoint <= 0) {
                addIssue("warning", "timing", "Layer '" + layer.name + "' [in: " + layer.inPoint.toFixed(2) + "s, out: " + layer.outPoint.toFixed(2) + "s] is positioned entirely outside composition duration (" + comp.duration.toFixed(2) + "s).", "Adjust layer inPoint/outPoint or extend comp duration.", layer);
            }

            // Check 4: Check if opening has entrances
            if (layer.inPoint > 0.001 && layer.inPoint <= 0.5) {
                hasEarlyMotion = true;
            }

            // Check 5: Disabled Effects
            try {
                var fxGroup = layer.property("Effects");
                if (fxGroup) {
                    for (var f = 1; f <= fxGroup.numProperties; f++) {
                        var fx = fxGroup.property(f);
                        if (fx && fx.enabled === false) {
                            addIssue("info", "effect", "Effect '" + fx.name + "' on layer '" + layer.name + "' is disabled.", "Enable the effect or delete it if unused.", layer);
                        }
                    }
                }
            } catch (eFx) {}

            // Check 6: Walk all properties for expression errors and keyframe issues
            walkProperties(layer, function (prop) {
                // Expression error check (covers both active and AE auto-disabled errored expressions)
                try {
                    if (prop.canSetExpression) {
                        var errStr = prop.expressionError;
                        if (errStr && errStr.length > 0 && (prop.expressionEnabled || (prop.expression && String(prop.expression).length > 0))) {
                            addIssue("error", "expression", "Expression error on '" + layer.name + " > " + prop.name + "': " + errStr, "Fix expression syntax or referenced variable names.", layer);
                        }
                    }
                } catch (eExpr) {}

                // Keyframe checks
                try {
                    if (prop.numKeys && prop.numKeys > 0) {
                        for (var k = 1; k <= prop.numKeys; k++) {
                            var kt = prop.keyTime(k);

                            if (kt >= 0.001 && kt <= 0.5) {
                                hasEarlyMotion = true;
                            }

                            if (kt > layer.outPoint + 0.005) {
                                addIssue("warning", "timing", "Keyframe " + k + " at " + kt.toFixed(2) + "s on '" + layer.name + " > " + prop.name + "' is placed after layer outPoint (" + layer.outPoint.toFixed(2) + "s).", "Move keyframe inside active duration or extend layer outPoint.", layer);
                            } else if (kt < layer.inPoint - 0.005) {
                                addIssue("info", "timing", "Keyframe " + k + " at " + kt.toFixed(2) + "s on '" + layer.name + " > " + prop.name + "' is placed before layer inPoint (" + layer.inPoint.toFixed(2) + "s).", "Move keyframe inside active duration or adjust layer inPoint.", layer);
                            }

                            // Fast animation check (< 4 frames)
                            if (k < prop.numKeys) {
                                var nextKt = prop.keyTime(k + 1);
                                var dt = nextKt - kt;
                                var frameSpan = Math.round(dt / comp.frameDuration);
                                if (dt > 0.0001 && frameSpan < 4) {
                                    addIssue("warning", "timing", "Animation between keyframes " + k + " and " + (k + 1) + " on '" + layer.name + " > " + prop.name + "' spans only " + frameSpan + " frame(s) (< 4 frames). Motion may appear as a harsh cut or flicker.", "Extend keyframe easing duration to at least 6-12 frames for smooth animation.", layer);
                                }
                            }
                        }
                    }
                } catch (eKeys) {}
            });

            // Check 7: Wasted Layer - Opacity always 0%
            try {
                var opProp = layer.property("Transform").property("Opacity");
                if (opProp) {
                    if (opProp.numKeys === 0 && opProp.value === 0) {
                        addIssue("warning", "visibility", "Layer '" + layer.name + "' has static 0% opacity for its entire duration.", "Increase opacity or delete unused layer.", layer);
                    } else if (opProp.numKeys > 0) {
                        var allZero = true;
                        for (var ok = 1; ok <= opProp.numKeys; ok++) {
                            if (opProp.keyValue(ok) > 0) {
                                allZero = false;
                                break;
                            }
                        }
                        if (allZero) {
                            addIssue("warning", "visibility", "All opacity keyframes on layer '" + layer.name + "' are 0%. Layer is never visible.", "Animate opacity above 0% or delete layer.", layer);
                        }
                    }
                }
            } catch (eOpZero) {}

            // Check 8: Text specific checks (Tiny text, Contrast)
            if (lType === "text") {
                try {
                    var sourceTextProp = layer.property("Text").property("Source Text");
                    if (sourceTextProp) {
                        var textDoc = sourceTextProp.value;
                        var fontSize = textDoc.fontSize || 36;
                        var scaleY = 100;
                        try { scaleY = Math.abs(layer.property("Transform").property("Scale").value[1]); } catch (eSc) {}
                        var effectiveSize = fontSize * (scaleY / 100.0) * (1080.0 / comp.height);

                        if (effectiveSize < 24) {
                            addIssue("warning", "text", "Effective font size on '" + layer.name + "' is " + Math.round(effectiveSize) + "px (< 24px at 1080p equivalent). May be hard to read on mobile devices.", "Increase font size to at least 32-48px for legible titles.", layer);
                        }

                        // Contrast check against comp.bgColor
                        if (textDoc.applyFill && textDoc.fillColor && comp.bgColor) {
                            var ratio = calculateContrastRatio(textDoc.fillColor, comp.bgColor);
                            if (ratio < 3.0) {
                                addIssue("warning", "text", "Text contrast ratio on '" + layer.name + "' is " + ratio.toFixed(1) + ":1 against background (recommended minimum is 3:1).", "Increase color contrast between text fill and background, or add a dark drop shadow.", layer);
                            }
                        }
                    }
                } catch (eTextVal) {}
            }
        }

        // Check 9: Layout, Title-Safe, Off-screen, and Overlap across sample times
        var overlappingPairsReported = {};

        for (var tIdx = 0; tIdx < sampleTimes.length; tIdx++) {
            var stTime = sampleTimes[tIdx];
            var visibleTextLayersAtT = [];

            for (var lIdx = 1; lIdx <= comp.numLayers; lIdx++) {
                var lyr = comp.layer(lIdx);
                if (!lyr.enabled || stTime < lyr.inPoint || stTime > lyr.outPoint) {
                    continue;
                }

                var lyrOp = 100;
                try {
                    var opP = lyr.property("Transform").property("Opacity");
                    lyrOp = typeof opP.valueAtTime === "function" ? opP.valueAtTime(stTime, false) : opP.value;
                } catch (eOpSample) {}

                if (lyrOp <= 5) continue; // Layer is effectively transparent at this time

                var b = computeLayerBounds(comp, lyr, stTime);
                if (!b) continue;

                var lyrType = getLayerType(lyr);
                var isText = lyrType === "text";
                if (isText) {
                    visibleTextLayersAtT.push({ layer: lyr, bounds: b });

                    // Off-screen / clipped / action-safe (90% / 5% inset) / title-safe (80% / 10% inset) checks
                    if (b.right < 0 || b.left > comp.width || b.bottom < 0 || b.top > comp.height) {
                        addIssue("error", "layout", "Text layer '" + lyr.name + "' is completely off-screen at " + stTime.toFixed(2) + "s.", "Reposition text layer into composition viewport.", lyr);
                    } else if (b.left < 0 || b.right > comp.width || b.top < 0 || b.bottom > comp.height) {
                        addIssue("warning", "layout", "Text layer '" + lyr.name + "' is clipped by composition edges at " + stTime.toFixed(2) + "s.", "Scale down or reposition text inside comp boundaries.", lyr);
                    } else {
                        if (b.left < actionSafeLeft || b.right > actionSafeRight || b.top < actionSafeTop || b.bottom > actionSafeBottom) {
                            addIssue("warning", "layout", "Text layer '" + lyr.name + "' extends outside the 5% action-safe margin (90% area) at " + stTime.toFixed(2) + "s.", "Move text inside the inner 90% action-safe (and ideally 80% title-safe) area so it is not cropped on overscan displays.", lyr, { safeZone: "action-safe" });
                        }
                        if (b.left < titleSafeLeft || b.right > titleSafeRight || b.top < titleSafeTop || b.bottom > titleSafeBottom) {
                            addIssue("warning", "layout", "Text layer '" + lyr.name + "' extends outside the 10% title-safe margin at " + stTime.toFixed(2) + "s.", "Keep primary text inside the inner 80% title-safe area for broadcast and mobile margins.", lyr, { safeZone: "title-safe" });
                        }
                    }
                } else if (lyrType === "shape" || lyrType === "footage" || lyrType === "precomp") {
                    // Check non-full-bleed foreground visual layers against 5% action-safe margin (90% area)
                    var isFullBleed = (b.left <= 0 && b.right >= comp.width && b.top <= 0 && b.bottom >= comp.height) ||
                        (b.width >= comp.width * 0.95 && b.height >= comp.height * 0.95);
                    var isInsideComp = (b.left >= 0 && b.right <= comp.width && b.top >= 0 && b.bottom <= comp.height);
                    if (!isFullBleed && isInsideComp) {
                        if (b.left < actionSafeLeft || b.right > actionSafeRight || b.top < actionSafeTop || b.bottom > actionSafeBottom) {
                            addIssue("warning", "layout", "Layer '" + lyr.name + "' (" + lyrType + ") extends outside the 5% action-safe margin (90% area) at " + stTime.toFixed(2) + "s.", "Reposition or scale key visual elements inside the inner 90% action-safe zone.", lyr, { safeZone: "action-safe" });
                        }
                    }
                }
            }

            // Pairwise text overlap check
            for (var a = 0; a < visibleTextLayersAtT.length; a++) {
                for (var bIdx = a + 1; bIdx < visibleTextLayersAtT.length; bIdx++) {
                    var itemA = visibleTextLayersAtT[a];
                    var itemB = visibleTextLayersAtT[bIdx];
                    var pairKey = Math.min(itemA.layer.index, itemB.layer.index) + "_" + Math.max(itemA.layer.index, itemB.layer.index);

                    if (!overlappingPairsReported[pairKey]) {
                        var bA = itemA.bounds;
                        var bB = itemB.bounds;
                        var intersects = !(bA.right <= bB.left || bA.left >= bB.right || bA.bottom <= bB.top || bA.top >= bB.bottom);
                        if (intersects) {
                            overlappingPairsReported[pairKey] = true;
                            addIssue("warning", "layout", "Text layers '" + itemA.layer.name + "' and '" + itemB.layer.name + "' overlap each other at " + stTime.toFixed(2) + "s.", "Adjust layer positions or stagger in/out timing to prevent colliding typography.", itemA.layer);
                        }
                    }
                }
            }
        }

        // Check 10: Static Opening
        if (comp.duration >= 1.0 && !hasEarlyMotion) {
            addIssue("info", "timing", "First 0.5 seconds has no movement, keyframes, or layer transitions (static opening).", "Add an entrance animation, scale/opacity build, or stagger entrances during the first 0.5s.");
        }

        // Tally severity stats
        var errCount = 0;
        var warnCount = 0;
        var infoCount = 0;
        for (var iss = 0; iss < issues.length; iss++) {
            var sev = issues[iss].severity;
            if (sev === "error") errCount++;
            else if (sev === "warning") warnCount++;
            else infoCount++;
        }

        return {
            compName: comp.name,
            compId: comp.id,
            width: comp.width,
            height: comp.height,
            duration: comp.duration,
            frameRate: deliverySpec.frameRate,
            pixelAspect: deliverySpec.pixelAspect,
            resolutionFactor: deliverySpec.resolutionFactor,
            fontsCheckSupported: fontAudit.fontsCheckSupported,
            missingFonts: fontAudit.missingFonts,
            safeZones: safeZones,
            deliverySpec: deliverySpec,
            sampleTimes: sampleTimes,
            stats: {
                errors: errCount,
                warnings: warnCount,
                info: infoCount,
                total: issues.length
            },
            issues: issues
        };
    }

    // 4. ae_lint_expressions (read-only)
    function lintExpressions(params) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }

        var hasCompRef = !!(params && params.compRef && (
            (params.compRef.compId !== undefined && params.compRef.compId !== null && params.compRef.compId !== "") ||
            (params.compRef.compName !== undefined && params.compRef.compName !== null && params.compRef.compName !== "")
        ));

        var scope = (params && (params.scope === "comp" || params.scope === "project"))
            ? params.scope
            : (hasCompRef ? "comp" : "project");

        var includeDisabledExplicit = (params && typeof params.includeDisabled === "boolean")
            ? params.includeDisabled
            : null;
        var includeDisabled = includeDisabledExplicit === true;
        var includeAll = !!(params && params.includeAll === true);

        var compsToScan = [];
        if (scope === "comp") {
            compsToScan.push(findComp(params ? params.compRef : null));
        } else {
            for (var idx = 1; idx <= app.project.numItems; idx++) {
                var item = app.project.items ? app.project.items[idx] : app.project.item(idx);
                if (item instanceof CompItem) {
                    compsToScan.push(item);
                }
            }
        }

        var totalExpressions = 0;
        var enabledExpressions = 0;
        var disabledExpressions = 0;
        var errors = [];
        var disabledList = [];
        var allExpressions = [];

        for (var c = 0; c < compsToScan.length; c++) {
            var comp = compsToScan[c];
            for (var l = 1; l <= comp.numLayers; l++) {
                var layer = comp.layer(l);
                (function (targetComp, targetLayer) {
                    walkProperties(targetLayer, function (prop, pathSegments) {
                        var canExpr = false;
                        try { canExpr = !!prop.canSetExpression; } catch (eCan) { canExpr = false; }
                        if (!canExpr) return;

                        var exprText = "";
                        try { exprText = prop.expression ? String(prop.expression) : ""; } catch (eText) { exprText = ""; }
                        var errStr = "";
                        try { errStr = prop.expressionError ? String(prop.expressionError) : ""; } catch (eErr) { errStr = ""; }
                        var isEnabled = false;
                        try { isEnabled = !!prop.expressionEnabled; } catch (eEn) { isEnabled = false; }

                        if (exprText.length === 0 && errStr.length === 0) {
                            return;
                        }

                        totalExpressions++;
                        if (isEnabled) {
                            enabledExpressions++;
                        } else {
                            disabledExpressions++;
                        }

                        var entry = {
                            compId: targetComp.id,
                            compName: targetComp.name,
                            layerIndex: targetLayer.index,
                            layerName: targetLayer.name,
                            propertyPath: pathSegments.join(" > "),
                            matchName: prop.matchName ? String(prop.matchName) : "",
                            expressionEnabled: isEnabled,
                            expressionError: errStr,
                            expressionSnippet: makeExpressionSnippet(exprText, 200)
                        };

                        if (errStr.length > 0) {
                            errors.push(entry);
                        }
                        if (includeDisabled && !isEnabled) {
                            disabledList.push(entry);
                        }
                        if (includeAll) {
                            if (includeDisabledExplicit !== false || isEnabled) {
                                allExpressions.push(entry);
                            }
                        }
                    }, []);
                })(comp, layer);
            }
        }

        var output = {
            scope: scope,
            compsScanned: compsToScan.length,
            totalExpressions: totalExpressions,
            enabledExpressions: enabledExpressions,
            disabledExpressions: disabledExpressions,
            errorCount: errors.length,
            errors: errors
        };

        if (includeDisabled) {
            output.disabled = disabledList;
        }
        if (includeAll) {
            output.expressions = allExpressions;
        }

        return output;
    }

    // 3. ae_timeline_summary
    function getTimelineSummary(params) {
        var comp = findComp(params ? params.compRef : null);
        var lines = [];

        lines.push("================================================================================");
        lines.push("COMPOSITION: \"" + comp.name + "\" (ID: " + comp.id + ")");
        lines.push("Dimensions: " + comp.width + "x" + comp.height + " | Frame Rate: " + comp.frameRate + " fps | Duration: " + comp.duration.toFixed(2) + "s (" + Math.round(comp.duration * comp.frameRate) + " frames)");
        lines.push("Total Layers: " + comp.numLayers);
        lines.push("================================================================================");
        lines.push("");

        if (comp.numLayers === 0) {
            lines.push("(Empty composition - 0 layers)");
            return lines.join("\n");
        }

        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var lType = getLayerType(layer);
            var is3D = isLayer3D(layer);

            lines.push("[" + layer.index + "] \"" + layer.name + "\" (" + lType + (is3D ? ", 3D" : ", 2D") + (layer.enabled ? "" : ", DISABLED") + ")");
            lines.push("    - Timing: In: " + layer.inPoint.toFixed(2) + "s -> Out: " + layer.outPoint.toFixed(2) + "s (Span: " + (layer.outPoint - layer.inPoint).toFixed(2) + "s) | Start: " + layer.startTime.toFixed(2) + "s");

            if (layer.parent) {
                lines.push("    - Parent: [" + layer.parent.index + "] \"" + layer.parent.name + "\"");
            }

            // Keyframes and Expressions
            var keyframedProps = [];
            var expressionProps = [];

            walkProperties(layer, function (prop) {
                try {
                    if (prop.numKeys && prop.numKeys > 0) {
                        var firstT = prop.keyTime(1);
                        var lastT = prop.keyTime(prop.numKeys);
                        var pathSegments = [];
                        var pCur = prop;
                        while (pCur && pCur !== layer) {
                            pathSegments.unshift(pCur.name);
                            pCur = pCur.parentProperty;
                        }
                        var propPath = pathSegments.join(" > ");
                        keyframedProps.push(propPath + ": " + prop.numKeys + " keys [" + firstT.toFixed(2) + "s -> " + lastT.toFixed(2) + "s]");
                    }
                } catch (eK) {}

                try {
                    if (prop.canSetExpression && prop.expressionEnabled) {
                        var pSegments = [];
                        var pC = prop;
                        while (pC && pC !== layer) {
                            pSegments.unshift(pC.name);
                            pC = pC.parentProperty;
                        }
                        var exprPath = pSegments.join(" > ");
                        var hasErr = prop.expressionError && prop.expressionError.length > 0;
                        expressionProps.push(exprPath + (hasErr ? " (ERROR: " + prop.expressionError + ")" : ""));
                    }
                } catch (eX) {}
            });

            if (keyframedProps.length > 0) {
                lines.push("    - Keyframed Properties (" + keyframedProps.length + "):");
                for (var kp = 0; kp < keyframedProps.length; kp++) {
                    lines.push("        * " + keyframedProps[kp]);
                }
            } else {
                lines.push("    - Keyframes: None (static)");
            }

            // Effects
            var fxList = [];
            try {
                var fxGrp = layer.property("Effects");
                if (fxGrp && fxGrp.numProperties > 0) {
                    for (var f = 1; f <= fxGrp.numProperties; f++) {
                        var fx = fxGrp.property(f);
                        if (fx) {
                            fxList.push("\"" + fx.name + "\" [" + fx.matchName + "]" + (fx.enabled ? "" : " (DISABLED)"));
                        }
                    }
                }
            } catch (eFxList) {}

            if (fxList.length > 0) {
                lines.push("    - Effects (" + fxList.length + "): " + fxList.join(", "));
            }

            if (expressionProps.length > 0) {
                lines.push("    - Expressions (" + expressionProps.length + "):");
                for (var ep = 0; ep < expressionProps.length; ep++) {
                    lines.push("        * " + expressionProps[ep]);
                }
            }

            lines.push("");
        }

        return lines.join("\n");
    }

    // 5. ae_audit_comp (read-only DOM snapshot collector — renders ZERO frames)
    function auditCompSnapshot(params) {
        var comp = findComp(params ? params.compRef : null);
        var resFactor = [1, 1];
        try {
            if (comp.resolutionFactor && comp.resolutionFactor.length >= 2) {
                resFactor = [Number(comp.resolutionFactor[0]), Number(comp.resolutionFactor[1])];
            }
        } catch (eRes) {}

        var sampleTimes = [];
        if (params && params.checkTimes instanceof Array && params.checkTimes.length > 0) {
            for (var st = 0; st < params.checkTimes.length; st++) {
                var tv = Number(params.checkTimes[st]);
                if (!isNaN(tv)) sampleTimes.push(Math.max(0, Math.min(comp.duration, tv)));
            }
        } else {
            var dur = Math.max(0, comp.duration);
            var fd = comp.frameDuration || (1 / 24);
            sampleTimes = [0, dur * 0.25, dur * 0.5, dur * 0.75, Math.max(0, dur - fd)];
        }

        // First identify which layers are referenced as track mattes
        var matteSourceIndices = {};
        for (var m = 1; m <= comp.numLayers; m++) {
            var ml = comp.layer(m);
            try {
                if (ml.hasTrackMatte) {
                    if (ml.trackMatteLayer) {
                        matteSourceIndices[ml.trackMatteLayer.index] = true;
                    } else if (m > 1) {
                        matteSourceIndices[m - 1] = true;
                    }
                }
            } catch (eTm) {}
        }

        function collectExprErrors(group, prefix, outArr) {
            if (!group || group.numProperties === undefined) return;
            for (var p = 1; p <= group.numProperties; p++) {
                var child = null;
                try { child = group.property(p); } catch (eC) { continue; }
                if (!child) continue;
                var seg = prefix ? (prefix + " > " + child.name) : child.name;
                if (child.propertyType === PropertyType.PROPERTY) {
                    try {
                        if (child.expressionError && String(child.expressionError).length > 0) {
                            outArr.push({ path: seg, error: String(child.expressionError) });
                        }
                    } catch (eErr) {}
                } else if (child.numProperties !== undefined && child.numProperties > 0) {
                    collectExprErrors(child, seg, outArr);
                }
            }
        }

        var layersOut = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var lType = getLayerType(layer);
            var opacities = [];
            try {
                var opProp = layer.property("ADBE Transform Group").property("ADBE Opacity");
                if (opProp) {
                    for (var s = 0; s < sampleTimes.length; s++) {
                        opacities.push(Number(opProp.valueAtTime(sampleTimes[s], false)));
                    }
                }
            } catch (eOp) {}

            var hasMasks = false;
            try {
                var mp = layer.property("ADBE Mask Parade");
                if (mp && mp.numProperties > 0) hasMasks = true;
            } catch (eMk) {}

            var footageMissing = false;
            var footagePath = null;
            var opaqueFootage = false;
            try {
                if (layer.source && layer.source instanceof FootageItem) {
                    footageMissing = !!layer.source.footageMissing;
                    if (layer.source.file) footagePath = cleanPath(layer.source.file.fsName);
                    if (layer.source.mainSource) {
                        if (layer.source.mainSource instanceof SolidSource) {
                            opaqueFootage = true;
                        } else if (layer.source.mainSource.alphaMode === AlphaMode.IGNORE) {
                            opaqueFootage = true;
                        } else if (layer.source.mainSource.hasAlpha === false) {
                            opaqueFootage = true;
                        }
                    }
                }
            } catch (eFt) {}

            var tmType = "NONE";
            var tmIdx = null;
            try {
                if (layer.hasTrackMatte) {
                    tmType = String(layer.trackMatteType || "MATTE");
                    if (layer.trackMatteLayer) {
                        tmIdx = layer.trackMatteLayer.index;
                    } else if (layer.index > 1) {
                        tmIdx = layer.index - 1;
                    }
                }
            } catch (eTm2) {}

            var effectsOut = [];
            try {
                var fxParade = layer.property("ADBE Effect Parade");
                if (fxParade && fxParade.numProperties > 0) {
                    for (var f = 1; f <= fxParade.numProperties; f++) {
                        var fx = fxParade.property(f);
                        if (!fx) continue;
                        var layerInputs = [];
                        var blurRadius = null;
                        var glowBasedOn = null;
                        for (var ep = 1; ep <= fx.numProperties; ep++) {
                            var eProp = null;
                            try { eProp = fx.property(ep); } catch (eEp) { continue; }
                            if (!eProp || eProp.propertyType !== PropertyType.PROPERTY) continue;
                            try {
                                if (typeof PropertyValueType !== "undefined" && eProp.propertyValueType === PropertyValueType.LAYER_INDEX) {
                                    layerInputs.push({
                                        name: eProp.name,
                                        matchName: eProp.matchName,
                                        value: Number(eProp.value)
                                    });
                                }
                                if (fx.matchName === "ADBE Camera Lens Blur" && eProp.matchName === "ADBE Camera Lens Blur-0001") {
                                    blurRadius = Number(eProp.value);
                                }
                                if (fx.matchName === "ADBE Glo2" && eProp.matchName === "ADBE Glo2-0001") {
                                    glowBasedOn = Number(eProp.value);
                                }
                            } catch (eVal) {}
                        }
                        effectsOut.push({
                            index: f,
                            name: fx.name,
                            matchName: fx.matchName,
                            enabled: !!fx.enabled,
                            layerInputProps: layerInputs,
                            blurRadius: blurRadius,
                            glowBasedOn: glowBasedOn
                        });
                    }
                }
            } catch (eFx) {}

            var exprErrors = [];
            collectExprErrors(layer, "", exprErrors);

            var isGuide = false;
            try { isGuide = !!layer.guideLayer; } catch (eG) {}

            layersOut.push({
                index: layer.index,
                name: layer.name,
                type: lType,
                enabled: !!layer.enabled,
                isTrackMatte: !!matteSourceIndices[layer.index],
                guideLayer: isGuide,
                inPoint: layer.inPoint,
                outPoint: layer.outPoint,
                opacitiesAtSampleTimes: opacities,
                hasMasks: hasMasks,
                opaqueFootage: opaqueFootage,
                footageMissing: footageMissing,
                footagePath: footagePath,
                trackMatteType: tmType,
                trackMatteLayerIndex: tmIdx,
                effects: effectsOut,
                expressionErrors: exprErrors
            });
        }

        return {
            compId: comp.id,
            compName: comp.name,
            width: comp.width,
            height: comp.height,
            duration: comp.duration,
            frameRate: comp.frameRate,
            resolutionFactor: resFactor,
            draft3d: !!comp.draft3d,
            layers: layersOut
        };
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_get_layer_bounds = getLayerBounds;
    h.getLayerBounds = getLayerBounds;
    h.ae_qa_check = runQaCheck;
    h.runQaCheck = runQaCheck;
    h.ae_timeline_summary = getTimelineSummary;
    h.getTimelineSummary = getTimelineSummary;
    h.ae_lint_expressions = lintExpressions;
    h.lintExpressions = lintExpressions;
    h.ae_audit_comp = auditCompSnapshot;
    h.auditComp = auditCompSnapshot;
})();
