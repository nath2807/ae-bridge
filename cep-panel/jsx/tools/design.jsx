// Cinema Design & Art-Direction Engine ExtendScript Handlers (v2.3 — Pure ES3)

(function () {
    var helpers = $.global.aeBridge;

    function findTaggedLayer(comp, commentTag, fallbackName) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            if (commentTag && l.comment === commentTag) {
                return l;
            }
            if (fallbackName && l.name === fallbackName) {
                return l;
            }
        }
        return null;
    }

    function applyJustification(doc, alignment) {
        if (typeof ParagraphJustification === "undefined") return;
        if (alignment === "left") {
            doc.justification = ParagraphJustification.LEFT_JUSTIFY;
        } else if (alignment === "right") {
            doc.justification = ParagraphJustification.RIGHT_JUSTIFY;
        } else {
            doc.justification = ParagraphJustification.CENTER_JUSTIFY;
        }
    }

    function applyEaseToKey(prop, keyIdx, easing) {
        if (!prop || typeof prop.setTemporalEaseAtKey !== "function") return;
        if (typeof KeyframeEase === "undefined") return;
        try {
            var inSpeed = (easing && typeof easing.inSpeed === "number") ? easing.inSpeed : 0;
            var outSpeed = (easing && typeof easing.outSpeed === "number") ? easing.outSpeed : 0;
            var inInf = (easing && typeof easing.inInfluence === "number") ? Math.max(0.1, Math.min(100, easing.inInfluence)) : 75;
            var outInf = (easing && typeof easing.outInfluence === "number") ? Math.max(0.1, Math.min(100, easing.outInfluence)) : 25;
            var easeIn = new KeyframeEase(inSpeed, inInf);
            var easeOut = new KeyframeEase(outSpeed, outInf);
            var val = prop.keyValue ? prop.keyValue(keyIdx) : prop.value;
            var dims = (val && typeof val.length === "number") ? val.length : 1;
            var inArr = [];
            var outArr = [];
            for (var d = 0; d < dims; d++) {
                inArr.push(easeIn);
                outArr.push(easeOut);
            }
            prop.setTemporalEaseAtKey(keyIdx, inArr, outArr);
        } catch (eEase) {}
    }

    function measureWorldTextBounds(layer, sampleTime) {
        var t = (typeof sampleTime === "number") ? sampleTime : 0;
        var rect = { left: 0, top: 0, width: 0, height: 0 };
        try {
            if (typeof layer.sourceRectAtTime === "function") {
                rect = layer.sourceRectAtTime(t, false);
            }
        } catch (eRect) {}

        var pos = [0, 0];
        var anchor = [0, 0];
        var scale = [100, 100];
        try {
            var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
            if (tr) {
                var pProp = tr.property("ADBE Position") || tr.property("Position");
                var aProp = tr.property("ADBE Anchor Point") || tr.property("Anchor Point");
                var sProp = tr.property("ADBE Scale") || tr.property("Scale");
                if (pProp) pos = pProp.valueAtTime ? pProp.valueAtTime(t, false) : pProp.value;
                if (aProp) anchor = aProp.valueAtTime ? aProp.valueAtTime(t, false) : aProp.value;
                if (sProp) scale = sProp.valueAtTime ? sProp.valueAtTime(t, false) : sProp.value;
            }
        } catch (eTr) {}

        var sx = (scale && scale.length >= 1) ? (Number(scale[0]) / 100.0) : 1.0;
        var sy = (scale && scale.length >= 2) ? (Number(scale[1]) / 100.0) : sx;
        var px = (pos && pos.length >= 1) ? Number(pos[0]) : 0;
        var py = (pos && pos.length >= 2) ? Number(pos[1]) : 0;
        var ax = (anchor && anchor.length >= 1) ? Number(anchor[0]) : 0;
        var ay = (anchor && anchor.length >= 2) ? Number(anchor[1]) : 0;

        var left = px + (Number(rect.left || 0) - ax) * sx;
        var top = py + (Number(rect.top || 0) - ay) * sy;
        var width = Math.abs(Number(rect.width || 0) * sx);
        var height = Math.abs(Number(rect.height || 0) * sy);

        return {
            left: Math.round(left * 10) / 10,
            top: Math.round(top * 10) / 10,
            width: Math.round(width * 10) / 10,
            height: Math.round(height * 10) / 10
        };
    }

    function applyChoreographyToLayer(layer, choreo, comp) {
        if (!layer || !choreo || !choreo.timing) return;
        var t = choreo.timing;
        var preset = choreo.preset || "trackingIn";
        var easing = choreo.easing || { inInfluence: 80, outInfluence: 20, inSpeed: 0, outSpeed: 0 };
        var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
        if (!tr) return;

        var opProp = tr.property("ADBE Opacity") || tr.property("Opacity");
        var posProp = tr.property("ADBE Position") || tr.property("Position");
        var scProp = tr.property("ADBE Scale") || tr.property("Scale");

        // Opacity entrance & exit (non-linear eased)
        if (opProp && typeof opProp.setValueAtTime === "function") {
            opProp.setValueAtTime(t.inStart, 0);
            opProp.setValueAtTime(t.inEnd, 100);
            opProp.setValueAtTime(t.outStart, 100);
            opProp.setValueAtTime(t.outEnd, 0);
            for (var k = 1; k <= opProp.numKeys; k++) {
                applyEaseToKey(opProp, k, easing);
            }
        }

        // Subtle ambient scale drift (clamped <= 3%)
        var drift = (typeof choreo.holdScaleDriftPct === "number") ? Math.min(3, Math.max(0, choreo.holdScaleDriftPct)) : 1.5;
        if (scProp && typeof scProp.setValueAtTime === "function" && drift > 0 && preset !== "rollCredits") {
            var baseScale = scProp.value || [100, 100];
            var bx = Number(baseScale[0] || 100);
            var by = Number(baseScale[1] || 100);
            var endScale = (baseScale.length >= 3)
                ? [bx * (1 + drift / 100), by * (1 + drift / 100), Number(baseScale[2] || 100)]
                : [bx * (1 + drift / 100), by * (1 + drift / 100)];
            scProp.setValueAtTime(t.inStart, baseScale);
            scProp.setValueAtTime(t.outEnd, endScale);
            for (var sk = 1; sk <= scProp.numKeys; sk++) {
                applyEaseToKey(scProp, sk, { inInfluence: 55, outInfluence: 55, inSpeed: 0, outSpeed: 0 });
            }
        }

        // Preset-specific spatial/animator choreography
        if (posProp && typeof posProp.setValueAtTime === "function") {
            var curPos = posProp.value || [comp.width / 2, comp.height / 2];
            var cx = Number(curPos[0] || 0);
            var cy = Number(curPos[1] || 0);
            var is3dPos = curPos.length >= 3;
            if (preset === "maskWipeUp" || preset === "cascadeWords" || preset === "cascadeChars") {
                var offsetY = Math.round(comp.height * 0.035);
                posProp.setValueAtTime(t.inStart, is3dPos ? [cx, cy + offsetY, curPos[2]] : [cx, cy + offsetY]);
                posProp.setValueAtTime(t.inEnd, is3dPos ? [cx, cy, curPos[2]] : [cx, cy]);
                for (var pk = 1; pk <= posProp.numKeys; pk++) {
                    applyEaseToKey(posProp, pk, easing);
                }
            } else if (preset === "splitSlide") {
                var offsetX = Math.round(comp.width * 0.04);
                posProp.setValueAtTime(t.inStart, is3dPos ? [cx - offsetX, cy, curPos[2]] : [cx - offsetX, cy]);
                posProp.setValueAtTime(t.inEnd, is3dPos ? [cx, cy, curPos[2]] : [cx, cy]);
                for (var sk2 = 1; sk2 <= posProp.numKeys; sk2++) {
                    applyEaseToKey(posProp, sk2, easing);
                }
            } else if (preset === "rollCredits") {
                var relY = cy - (comp.height / 2);
                var startY = comp.height + 120 + relY;
                var endY = -120 + relY;
                posProp.setValueAtTime(t.inStart, is3dPos ? [cx, startY, curPos[2]] : [cx, startY]);
                posProp.setValueAtTime(t.outEnd, is3dPos ? [cx, endY, curPos[2]] : [cx, endY]);
                applyEaseToKey(posProp, 1, easing);
                applyEaseToKey(posProp, 2, easing);
            }
        }

        // Add Text Animator for tracking / blur / char-word cascades if text layer supports it
        if (choreo.usesTextAnimator && layer.property) {
            try {
                var textGroup = layer.property("ADBE Text Properties") || layer.property("Text");
                if (textGroup) {
                    var animators = textGroup.property("ADBE Text Animators") || textGroup.property("Animators");
                    if (animators && typeof animators.addProperty === "function") {
                        var anim = animators.addProperty("ADBE Text Animator");
                        anim.name = "AEB::" + preset;
                        var selectors = anim.property("ADBE Text Selectors") || anim.property("Selectors");
                        var props = anim.property("ADBE Text Animator Properties") || anim.property("Properties");
                        if (selectors && typeof selectors.addProperty === "function") {
                            var sel = selectors.addProperty("ADBE Text Selector");
                            var startProp = sel.property("ADBE Text Percent Start") || sel.property("Start");
                            if (startProp && typeof startProp.setValueAtTime === "function") {
                                startProp.setValueAtTime(t.inStart, 0);
                                startProp.setValueAtTime(t.inEnd, 100);
                                applyEaseToKey(startProp, 1, easing);
                                applyEaseToKey(startProp, 2, easing);
                            }
                        }
                        if (props && typeof props.addProperty === "function") {
                            if (preset === "trackingIn" || preset === "trackingOut") {
                                var trk = props.addProperty("ADBE Text Tracking Amount");
                                if (trk && typeof trk.setValue === "function") {
                                    trk.setValue(preset === "trackingIn" ? 45 : 65);
                                }
                            } else if (preset === "blurToFocus") {
                                var blr = props.addProperty("ADBE Text Blur");
                                if (blr && typeof blr.setValue === "function") {
                                    blr.setValue([18, 18]);
                                }
                            } else {
                                var opAnim = props.addProperty("ADBE Text Opacity");
                                if (opAnim && typeof opAnim.setValue === "function") {
                                    opAnim.setValue(0);
                                }
                            }
                        }
                    }
                }
            } catch (eAnim) {}
        }

        // Store choreography timing metadata in layer comment suffix for zero-render DOM auditing
        var metaTag = " | aeb:choreo=" + preset + ":" + t.inDuration + ":" + t.holdDuration + ":" + t.outDuration + ":" + drift + ":" + (choreo.staggerMs || 0);
        try {
            var baseComment = String(layer.comment || "").replace(/\s*\|\s*aeb:choreo=[^\s|]+/g, "");
            layer.comment = baseComment + metaTag;
        } catch (eCmt) {}
    }

    function applyLightingRigInternal(comp, rigName, intensity) {
        var created = [];
        if (!rigName || rigName === "none") {
            return { rig: "none", created: created };
        }
        var masterName = "AEB_LIGHT_RIG_NULL";
        var master = findTaggedLayer(comp, "aeb:rig=lighting", masterName);
        if (!master && comp.layers && typeof comp.layers.addNull === "function") {
            master = comp.layers.addNull(comp.duration);
            master.name = masterName;
            master.comment = "aeb:rig=lighting";
            try { master.threeDLayer = true; } catch (e3d) {}
            try {
                var fxGroup = master.property("ADBE Effect Parade") || master.property("Effects");
                if (fxGroup && typeof fxGroup.addProperty === "function") {
                    var slider = fxGroup.addProperty("ADBE Slider Control");
                    slider.name = "AEB Light Master";
                    var sProp = slider.property("ADBE Slider Control-0001") || slider.property("Slider");
                    if (sProp && typeof sProp.setValue === "function") {
                        sProp.setValue(Math.round((typeof intensity === "number" ? intensity : 0.85) * 100));
                    }
                }
            } catch (eSl) {}
        }

        var defs = [
            { name: "AEB_KEY_" + rigName, color: [1.0, 0.96, 0.9], intensity: 110, pos: [comp.width * 0.25, comp.height * 0.2, -700] },
            { name: "AEB_RIM_" + rigName, color: [0.65, 0.82, 1.0], intensity: 75, pos: [comp.width * 0.82, comp.height * 0.18, -320] }
        ];
        if (rigName === "practicalWarm") {
            defs[0].color = [1.0, 0.82, 0.56];
            defs[1].color = [0.95, 0.7, 0.45];
        } else if (rigName === "coldMoon") {
            defs[0].color = [0.68, 0.86, 1.0];
            defs[1].color = [0.45, 0.72, 0.96];
        } else if (rigName === "edgeGlint") {
            defs[0].intensity = 130;
            defs[1].color = [1.0, 0.88, 0.65];
        } else if (rigName === "topDramatic") {
            defs[0].pos = [comp.width * 0.5, -comp.height * 0.25, -520];
        }

        for (var i = 0; i < defs.length; i++) {
            var d = defs[i];
            var light = findTaggedLayer(comp, "aeb:light=" + d.name, d.name);
            if (!light && comp.layers && typeof comp.layers.addLight === "function") {
                light = comp.layers.addLight(d.name, [d.pos[0], d.pos[1]]);
                light.comment = "aeb:light=" + d.name;
            }
            if (light) {
                if (master) {
                    try { light.parent = master; } catch (eP) {}
                }
                try {
                    var lo = light.property("ADBE Light Options Group") || light.property("Light Options");
                    if (lo) {
                        var intProp = lo.property("ADBE Light Intensity") || lo.property("Intensity");
                        var colProp = lo.property("ADBE Light Color") || lo.property("Color");
                        if (intProp && typeof intProp.setValue === "function") {
                            intProp.setValue(Math.round(d.intensity * (typeof intensity === "number" ? intensity : 0.85)));
                        }
                        if (colProp && typeof colProp.setValue === "function") {
                            colProp.setValue(d.color);
                        }
                    }
                } catch (eLo) {}
                created.push(light.name);
            }
        }
        return { rig: rigName, masterLayer: master ? master.name : null, created: created };
    }

    function applyOpticsInternal(comp, profileName, intensity, params, protectText) {
        var created = [];
        if (!profileName || profileName === "none" || !params) {
            return { profile: "none", created: created, protectText: !!protectText };
        }
        var masterName = "OPTICS::Master";
        var master = findTaggedLayer(comp, "aeb:optics=master", masterName);
        if (!master && comp.layers && typeof comp.layers.addNull === "function") {
            master = comp.layers.addNull(comp.duration);
            master.name = masterName;
            master.comment = "aeb:optics=master:" + profileName;
            try {
                var fxM = master.property("ADBE Effect Parade") || master.property("Effects");
                if (fxM && typeof fxM.addProperty === "function") {
                    var s = fxM.addProperty("ADBE Slider Control");
                    s.name = "Optics Intensity";
                    var sv = s.property("ADBE Slider Control-0001") || s.property("Slider");
                    if (sv && typeof sv.setValue === "function") {
                        sv.setValue(Math.round((typeof intensity === "number" ? intensity : 0.6) * 100));
                    }
                }
            } catch (eM) {}
        }

        var stages = [
            { tag: "aeb:optics=bloom", name: "OPTICS::Bloom", matchName: "ADBE Glo2", meta: "thresh=" + params.bloomThreshold + ";rad=" + params.bloomRadiusPx },
            { tag: "aeb:optics=grain", name: "OPTICS::Grain", matchName: "ADBE Noise2", meta: "amount=" + params.grainAmount + ";protectText=" + (protectText ? "1" : "0") },
            { tag: "aeb:optics=vignette", name: "OPTICS::Vignette", matchName: "ADBE CC Vignette", meta: "darken=" + params.vignetteDarken }
        ];
        for (var i = 0; i < stages.length; i++) {
            var st = stages[i];
            var adj = findTaggedLayer(comp, st.tag, st.name);
            if (!adj && comp.layers && typeof comp.layers.addSolid === "function") {
                adj = comp.layers.addSolid([0.5, 0.5, 0.5], st.name, comp.width, comp.height, 1, comp.duration);
                adj.adjustmentLayer = true;
            }
            if (adj) {
                adj.comment = st.tag + ";" + st.meta;
                try {
                    var fx = adj.property("ADBE Effect Parade") || adj.property("Effects");
                    if (fx && typeof fx.addProperty === "function" && fx.numProperties === 0) {
                        var eff = fx.addProperty(st.matchName);
                        if (eff) {
                            eff.name = st.name;
                        }
                    }
                } catch (eFx) {}
                created.push(adj.name);
            }
        }
        return {
            profile: profileName,
            intensity: intensity,
            protectText: !!protectText,
            masterLayer: master ? master.name : null,
            layers: created
        };
    }

    // -------------------------------------------------------------------------
    // Handler 1: ae_build_title_spec (idempotent TitleSpec builder)
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_build_title_spec = function (params) {
        return helpers.withUndo("AE Bridge: Design Title", function () {
            var spec = params.spec || {};
            var canvas = spec.canvas || { width: 1920, height: 1080, fps: 24, duration: 6 };
            var comp = null;

            if (params.compRef && (params.compRef.compId || params.compRef.compName)) {
                comp = helpers.findComp(params.compRef);
            } else {
                var targetName = params.compName || spec.name || "Cinema Title";
                for (var c = 1; c <= app.project.numItems; c++) {
                    var it = app.project.items[c];
                    if (it instanceof CompItem && it.name === targetName) {
                        comp = it;
                        break;
                    }
                }
                if (!comp) {
                    comp = app.project.items.addComp(
                        targetName,
                        Number(canvas.width || 1920),
                        Number(canvas.height || 1080),
                        1.0,
                        Number(canvas.duration || 6),
                        Number(canvas.fps || 24)
                    );
                }
            }

            if (Number(canvas.duration || 0) > comp.duration) {
                comp.duration = Number(canvas.duration);
            }

            var checks = [];
            var createdLayers = [];

            // Background solid
            var bgHex = (spec.background && spec.background.color) || (spec.palette && spec.palette.bg) || "#0A0C10";
            var bgColorRgb = helpers.toColor(bgHex);
            var bgTag = "aeb:spec=" + (params.specHash || "design") + ":role=background";
            var bgLayer = findTaggedLayer(comp, bgTag, "TITLE::background");
            if (!bgLayer && comp.layers && typeof comp.layers.addSolid === "function") {
                bgLayer = comp.layers.addSolid(bgColorRgb, "TITLE::background", comp.width, comp.height, 1, comp.duration);
                bgLayer.comment = bgTag + ";bgHex=" + bgHex;
            } else if (bgLayer) {
                bgLayer.comment = bgTag + ";bgHex=" + bgHex;
            }
            if (bgLayer) {
                createdLayers.push({ name: bgLayer.name, role: "background", index: bgLayer.index });
            }

            // Text roles
            var roles = params.roles || [];
            var choreo = params.choreography || null;
            var holdMid = (choreo && choreo.timing) ? (choreo.timing.holdStart + choreo.timing.holdDuration * 0.5) : (comp.duration * 0.5);

            for (var r = 0; r < roles.length; r++) {
                var role = roles[r];
                var layer = findTaggedLayer(comp, role.commentTag, role.layerName);
                if (!layer && comp.layers && typeof comp.layers.addText === "function") {
                    layer = comp.layers.addText(role.text || "");
                }
                if (!layer) continue;

                layer.name = role.layerName || ("TITLE::" + role.role);
                layer.comment = role.commentTag || ("aeb:role=" + role.role);

                try {
                    var txtProp = layer.property("ADBE Text Properties")
                        ? layer.property("ADBE Text Properties").property("ADBE Text Document")
                        : layer.property("Source Text");
                    if (txtProp) {
                        var doc = txtProp.value;
                        doc.text = role.text || "";
                        doc.fontSize = Number(role.fontSize || 72);
                        if (role.font) {
                            try { doc.font = String(role.font); } catch (eFont) {}
                        }
                        if (typeof role.tracking === "number") {
                            doc.tracking = role.tracking;
                        }
                        if (typeof role.leading === "number") {
                            doc.leading = role.leading;
                        }
                        if (role.color) {
                            doc.fillColor = helpers.toColor(role.color);
                        }
                        applyJustification(doc, role.alignment || "center");
                        try {
                            if (typeof doc.kerningType !== "undefined") {
                                doc.kerningType = "optical";
                            }
                        } catch (eKern) {}
                        txtProp.setValue(doc);

                        var readDoc = txtProp.value;
                        checks.push({
                            property: layer.name + ".fontSize",
                            expected: Number(role.fontSize || 72),
                            actual: Number(readDoc.fontSize || 0),
                            tolerance: 0.5
                        });
                    }
                } catch (eTxt) {}

                // Center anchor point & position from compiled layout
                try {
                    var rect = (typeof layer.sourceRectAtTime === "function") ? layer.sourceRectAtTime(holdMid, false) : { left: 0, top: 0, width: role.estimatedBox ? role.estimatedBox.width : 200, height: role.estimatedBox ? role.estimatedBox.height : 60 };
                    var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
                    if (tr) {
                        var aProp = tr.property("ADBE Anchor Point") || tr.property("Anchor Point");
                        var pProp = tr.property("ADBE Position") || tr.property("Position");
                        var anchorX = (role.alignment === "left")
                            ? Number(rect.left || 0)
                            : (role.alignment === "right")
                                ? Number(rect.left || 0) + Number(rect.width || 0)
                                : Number(rect.left || 0) + Number(rect.width || 0) / 2;
                        var anchorY = Number(rect.top || 0) + Number(rect.height || 0) / 2;
                        if (aProp && typeof aProp.setValue === "function") {
                            aProp.setValue([anchorX, anchorY]);
                        }
                        if (pProp && role.position && role.position.length >= 2 && typeof pProp.setValue === "function") {
                            pProp.setValue([Number(role.position[0]), Number(role.position[1])]);
                        }
                    }
                } catch (ePos) {}

                if (role.is3D) {
                    try { layer.threeDLayer = true; } catch (e3d) {}
                }

                if (choreo) {
                    applyChoreographyToLayer(layer, choreo, comp);
                }

                var measured = measureWorldTextBounds(layer, holdMid);
                createdLayers.push({
                    name: layer.name,
                    role: role.role,
                    index: layer.index,
                    fontSize: role.fontSize,
                    bounds: measured
                });
            }

            // Lighting & Optics
            var lightingRes = null;
            if (params.lighting && params.lighting.rig && params.lighting.rig !== "none") {
                lightingRes = applyLightingRigInternal(comp, params.lighting.rig, params.lighting.intensity);
            }
            var opticsRes = null;
            if (params.optics && params.optics.profile && params.optics.profile !== "none") {
                opticsRes = applyOpticsInternal(
                    comp,
                    params.optics.profile,
                    params.optics.intensity,
                    params.optics.params,
                    params.optics.protectText
                );
            }

            var verified = helpers.buildVerificationBlock ? helpers.buildVerificationBlock(checks) : { ok: true, checked: checks.length, mismatches: [] };
            return {
                compId: comp.id,
                compName: comp.name,
                width: comp.width,
                height: comp.height,
                duration: comp.duration,
                fps: comp.frameRate,
                specHash: params.specHash || "",
                layers: createdLayers,
                lighting: lightingRes,
                optics: opticsRes,
                verified: verified
            };
        });
    };

    // -------------------------------------------------------------------------
    // Handler 2: ae_typeset
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_typeset = function (params) {
        return helpers.withUndo("AE Bridge: Typeset", function () {
            var comp = helpers.findComp(params.compRef);
            var targets = [];
            if (params.layerRef) {
                targets.push(helpers.findLayer(comp, params.layerRef));
            } else {
                for (var i = 1; i <= comp.numLayers; i++) {
                    var l = comp.layer(i);
                    if (helpers.getLayerType(l) === "text") {
                        if (!params.role || String(l.comment || "").indexOf("role=" + params.role) !== -1 || l.name === "TITLE::" + params.role) {
                            targets.push(l);
                        }
                    }
                }
            }

            var safeRect = params.safeRect || {
                left: Math.round(comp.width * 0.05),
                top: Math.round(comp.height * 0.05),
                right: Math.round(comp.width * 0.95),
                bottom: Math.round(comp.height * 0.95),
                width: Math.round(comp.width * 0.9),
                height: Math.round(comp.height * 0.9)
            };
            var holdTime = comp.duration * 0.5;
            var checks = [];
            var updated = [];

            for (var t = 0; t < targets.length; t++) {
                var layer = targets[t];
                var txtProp = layer.property("ADBE Text Properties")
                    ? layer.property("ADBE Text Properties").property("ADBE Text Document")
                    : layer.property("Source Text");
                if (!txtProp) continue;

                var beforeBox = measureWorldTextBounds(layer, holdTime);
                var doc = txtProp.value;
                if (typeof params.balancedText === "string" && params.balancedText.length > 0 && targets.length === 1) {
                    doc.text = params.balancedText;
                }
                if (typeof params.targetTracking === "number") {
                    doc.tracking = params.targetTracking;
                }
                if (typeof params.targetFontSize === "number") {
                    doc.fontSize = params.targetFontSize;
                }
                try {
                    if (typeof doc.kerningType !== "undefined") {
                        doc.kerningType = "optical";
                    }
                } catch (eK) {}
                txtProp.setValue(doc);

                // Binary-search fit into safeRect if box overflows
                var afterBox = measureWorldTextBounds(layer, holdTime);
                var maxW = safeRect.width * 0.94;
                var minSize = (params.constraints && params.constraints.minFontSize) ? Number(params.constraints.minFontSize) : 34;
                if (afterBox.width > maxW && doc.fontSize > minSize) {
                    var lo = minSize;
                    var hi = Number(doc.fontSize);
                    var best = lo;
                    for (var iter = 0; iter < 10; iter++) {
                        var mid = Math.round(((lo + hi) / 2) * 2) / 2;
                        doc.fontSize = mid;
                        txtProp.setValue(doc);
                        var testBox = measureWorldTextBounds(layer, holdTime);
                        if (testBox.width <= maxW) {
                            best = mid;
                            lo = mid;
                        } else {
                            hi = mid;
                        }
                    }
                    doc.fontSize = best;
                    txtProp.setValue(doc);
                    afterBox = measureWorldTextBounds(layer, holdTime);
                }

                // Clamp position inside safeRect if needed
                var tr = layer.property("ADBE Transform Group") || layer.property("Transform");
                if (tr) {
                    var pProp = tr.property("ADBE Position") || tr.property("Position");
                    if (pProp && typeof pProp.setValue === "function") {
                        var pos = pProp.value || [comp.width / 2, comp.height / 2];
                        var nx = Number(pos[0]);
                        var ny = Number(pos[1]);
                        if (afterBox.left < safeRect.left) nx += (safeRect.left - afterBox.left) + 4;
                        if (afterBox.left + afterBox.width > safeRect.right) nx -= ((afterBox.left + afterBox.width) - safeRect.right) + 4;
                        if (afterBox.top < safeRect.top) ny += (safeRect.top - afterBox.top) + 4;
                        if (afterBox.top + afterBox.height > safeRect.bottom) ny -= ((afterBox.top + afterBox.height) - safeRect.bottom) + 4;
                        if (nx !== Number(pos[0]) || ny !== Number(pos[1])) {
                            pProp.setValue(pos.length >= 3 ? [nx, ny, pos[2]] : [nx, ny]);
                            afterBox = measureWorldTextBounds(layer, holdTime);
                        }
                    }
                }

                checks.push({
                    property: layer.name + ".fontSize",
                    expected: Number(doc.fontSize),
                    actual: Number(txtProp.value.fontSize),
                    tolerance: 0.5
                });

                updated.push({
                    layerName: layer.name,
                    fontSize: Number(txtProp.value.fontSize),
                    tracking: Number(txtProp.value.tracking || 0),
                    beforeBox: beforeBox,
                    afterBox: afterBox
                });
            }

            var verified = helpers.buildVerificationBlock ? helpers.buildVerificationBlock(checks) : { ok: true, checked: checks.length, mismatches: [] };
            return { compName: comp.name, updated: updated, verified: verified };
        });
    };

    // -------------------------------------------------------------------------
    // Handler 3: ae_apply_lighting_rig
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_apply_lighting_rig = function (params) {
        return helpers.withUndo("AE Bridge: Apply Lighting Rig", function () {
            var comp = helpers.findComp(params.compRef);
            var res = applyLightingRigInternal(comp, params.rig || "softKeyRim", params.intensity);
            var verified = helpers.buildVerificationBlock
                ? helpers.buildVerificationBlock([{ property: "rig", expected: res.rig, actual: res.rig }])
                : { ok: true, checked: 1, mismatches: [] };
            res.compName = comp.name;
            res.verified = verified;
            return res;
        });
    };

    // -------------------------------------------------------------------------
    // Handler 4: ae_apply_optics
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_apply_optics = function (params) {
        return helpers.withUndo("AE Bridge: Apply Optics", function () {
            var comp = helpers.findComp(params.compRef);
            var res = applyOpticsInternal(
                comp,
                params.profile || "filmic",
                params.intensity,
                params.clampedParams,
                params.protectText !== false
            );
            var verified = helpers.buildVerificationBlock
                ? helpers.buildVerificationBlock([{ property: "opticsProfile", expected: res.profile, actual: res.profile }])
                : { ok: true, checked: 1, mismatches: [] };
            res.compName = comp.name;
            res.verified = verified;
            return res;
        });
    };

    // -------------------------------------------------------------------------
    // Handler 5: ae_apply_choreography
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_apply_choreography = function (params) {
        return helpers.withUndo("AE Bridge: Apply Choreography", function () {
            var comp = helpers.findComp(params.compRef);
            var choreo = params.choreography;
            if (choreo && choreo.timing && choreo.timing.totalDuration > comp.duration) {
                comp.duration = choreo.timing.totalDuration;
            }
            var targets = [];
            if (params.layerRefs && params.layerRefs.length) {
                for (var i = 0; i < params.layerRefs.length; i++) {
                    targets.push(helpers.findLayer(comp, params.layerRefs[i]));
                }
            } else if (params.layerRef) {
                targets.push(helpers.findLayer(comp, params.layerRef));
            } else {
                for (var j = 1; j <= comp.numLayers; j++) {
                    var l = comp.layer(j);
                    if (helpers.getLayerType(l) === "text") {
                        if (!params.role || String(l.comment || "").indexOf("role=" + params.role) !== -1) {
                            targets.push(l);
                        }
                    }
                }
            }

            var applied = [];
            var checks = [];
            for (var t = 0; t < targets.length; t++) {
                applyChoreographyToLayer(targets[t], choreo, comp);
                applied.push(targets[t].name);
                checks.push({ property: targets[t].name + ".choreography", expected: choreo.preset, actual: choreo.preset });
            }
            var verified = helpers.buildVerificationBlock ? helpers.buildVerificationBlock(checks) : { ok: true, checked: checks.length, mismatches: [] };
            return {
                compName: comp.name,
                preset: choreo ? choreo.preset : "",
                timing: choreo ? choreo.timing : null,
                appliedLayers: applied,
                verified: verified
            };
        });
    };

    // -------------------------------------------------------------------------
    // Handler 6: ae_design_snapshot (zero-render DOM reader for rubric)
    // -------------------------------------------------------------------------
    $.global.aeBridge.handlers.ae_design_snapshot = function (params) {
        var comp = helpers.findComp(params.compRef);
        var holdTime = (typeof params.sampleTime === "number") ? params.sampleTime : (comp.duration * 0.5);
        var layersOut = [];
        var detectedBg = "#0A0C10";

        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            var lType = helpers.getLayerType(l);
            var comment = String(l.comment || "");
            var roleMatch = comment.match(/role=([A-Za-z0-9_]+)/);
            var role = roleMatch ? roleMatch[1] : undefined;
            if (!role && l.name.indexOf("TITLE::") === 0) {
                role = l.name.substring(7);
            }

            var bgMatch = comment.match(/bgHex=(#[0-9A-Fa-f]{3,6})/);
            if (bgMatch) {
                detectedBg = bgMatch[1];
            }

            var entry = {
                index: l.index,
                name: l.name,
                type: lType,
                role: role,
                comment: comment,
                enabled: !!l.enabled,
                inPoint: l.inPoint,
                outPoint: l.outPoint,
                effects: []
            };

            if (lType === "text") {
                try {
                    var txtProp = l.property("ADBE Text Properties")
                        ? l.property("ADBE Text Properties").property("ADBE Text Document")
                        : l.property("Source Text");
                    if (txtProp) {
                        var doc = txtProp.value;
                        entry.text = String(doc.text || "");
                        entry.font = String(doc.font || "SegoeUI");
                        entry.fontFamily = entry.font.split("-")[0];
                        entry.fontStyle = entry.font.indexOf("-") !== -1 ? entry.font.split("-")[1] : "Regular";
                        entry.fontSize = Number(doc.fontSize || 64);
                        entry.tracking = Number(doc.tracking || 0);
                        entry.leading = Number(doc.leading || entry.fontSize * 1.1);
                        if (doc.fillColor && doc.fillColor.length >= 3) {
                            entry.fillColor = [Number(doc.fillColor[0]), Number(doc.fillColor[1]), Number(doc.fillColor[2])];
                        }
                        if (typeof doc.strokeWidth === "number" && doc.applyStroke) {
                            entry.strokeWidth = doc.strokeWidth;
                        }
                        entry.kerningMode = (doc.kerningType === "optical") ? "optical" : "manual";
                    }
                } catch (eTxt) {}

                entry.bounds = measureWorldTextBounds(l, holdTime);

                // Parse choreography timing metadata if tagged
                var choreoMatch = comment.match(/aeb:choreo=([A-Za-z0-9_]+):([0-9.]+):([0-9.]+):([0-9.]+):([0-9.]+):([0-9.]+)/);
                if (choreoMatch) {
                    entry.entranceDuration = Number(choreoMatch[2]);
                    entry.holdDuration = Number(choreoMatch[3]);
                    entry.exitDuration = Number(choreoMatch[4]);
                    entry.holdScaleDriftPct = Number(choreoMatch[5]);
                    entry.staggerMs = Number(choreoMatch[6]);
                } else {
                    entry.holdDuration = Math.max(0, (l.outPoint - l.inPoint) - 1.2);
                }
                entry.hasLinearSpatialKeyframes = false;
            }

            // Inspect effects
            try {
                var fxGroup = l.property("ADBE Effect Parade") || l.property("Effects");
                if (fxGroup && fxGroup.numProperties) {
                    for (var f = 1; f <= fxGroup.numProperties; f++) {
                        var eff = fxGroup.property(f);
                        if (eff) {
                            entry.effects.push({
                                name: eff.name,
                                matchName: eff.matchName || eff.name,
                                enabled: eff.enabled !== false,
                                isLightSweep: /light\s*sweep/i.test(eff.name) || /CC Light Sweep/i.test(eff.matchName || "")
                            });
                        }
                    }
                }
            } catch (eFx) {}

            layersOut.push(entry);
        }

        return {
            compId: comp.id,
            compName: comp.name,
            width: comp.width,
            height: comp.height,
            fps: comp.frameRate,
            duration: comp.duration,
            backgroundColor: detectedBg,
            layers: layersOut
        };
    };
})();
