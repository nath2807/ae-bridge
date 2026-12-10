// Effects tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading effects.jsx");
    }

    function listInstalledEffects(params) {
        var list = [];
        var filter = (params && params.filter) ? String(params.filter).toLowerCase() : null;
        if (!app.effects) return list;

        for (var i = 0; i < app.effects.length; i++) {
            var fx = app.effects[i];
            var dName = fx.displayName || "";
            var mName = fx.matchName || "";
            var cat = fx.category || "";

            if (filter) {
                if (dName.toLowerCase().indexOf(filter) === -1 &&
                    mName.toLowerCase().indexOf(filter) === -1 &&
                    cat.toLowerCase().indexOf(filter) === -1) {
                    continue;
                }
            }

            list.push({
                displayName: dName,
                matchName: mName,
                category: cat
            });
        }
        return list;
    }

    function findEffectInLayer(layer, effectRef) {
        var fxParade = layer.property("ADBE Effect Parade");
        if (!fxParade || fxParade.numProperties === 0) {
            throw new Error("Layer '" + layer.name + "' has no effects applied.");
        }
        if (typeof effectRef === "number" || (!isNaN(Number(effectRef)) && typeof effectRef !== "string")) {
            var idx = Number(effectRef);
            if (idx >= 1 && idx <= fxParade.numProperties) {
                return fxParade.property(idx);
            }
            throw new Error("Effect index " + idx + " out of range (1-" + fxParade.numProperties + ") on layer '" + layer.name + "'.");
        }
        var refStr = String(effectRef);
        var direct = null;
        try {
            direct = fxParade.property(refStr);
        } catch (e) {
            direct = null;
        }
        if (direct) return direct;

        for (var i = 1; i <= fxParade.numProperties; i++) {
            var fx = fxParade.property(i);
            if (fx && (fx.name === refStr || fx.matchName === refStr ||
                fx.name.toLowerCase() === refStr.toLowerCase() ||
                fx.matchName.toLowerCase() === refStr.toLowerCase())) {
                return fx;
            }
        }
        throw new Error("Effect '" + refStr + "' not found on layer '" + layer.name + "'.");
    }

    function snapshotLayerEffects(layer) {
        var names = [];
        var fxParade = null;
        try {
            fxParade = layer.property("ADBE Effect Parade");
        } catch (e) {
            fxParade = null;
        }
        if (fxParade && fxParade.numProperties > 0) {
            for (var i = 1; i <= fxParade.numProperties; i++) {
                var fx = fxParade.property(i);
                if (fx) {
                    names.push(fx.name);
                }
            }
        }
        return {
            count: names.length,
            names: names
        };
    }

    function addEffect(params) {
        return withUndo("Add Effect", function () {
            if (!params || !params.effect) {
                throw new Error("Effect name or matchName is required.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            var fxParade = layer.property("ADBE Effect Parade");
            if (!fxParade) {
                throw new Error("Layer '" + layer.name + "' does not support effects.");
            }

            var effectIdentifier = String(params.effect);
            var fx = null;
            try {
                fx = fxParade.addProperty(effectIdentifier);
            } catch (e) {
                throw new Error("Failed to add effect '" + effectIdentifier + "': " + (e.message || e.toString()));
            }

            if (!fx) {
                throw new Error("Failed to add effect '" + effectIdentifier + "'.");
            }

            var verifyChecks = [];
            if (params.properties && typeof params.properties === "object") {
                for (var pName in params.properties) {
                    if (params.properties.hasOwnProperty(pName)) {
                        var pVal = params.properties[pName];
                        var targetProp = null;
                        try {
                            targetProp = fx.property(pName);
                        } catch (e) {
                            targetProp = null;
                        }
                        if (!targetProp) {
                            for (var p = 1; p <= fx.numProperties; p++) {
                                var childProp = fx.property(p);
                                if (childProp && (childProp.name === pName || childProp.matchName === pName ||
                                    childProp.name.toLowerCase() === pName.toLowerCase() ||
                                    childProp.matchName.toLowerCase() === pName.toLowerCase())) {
                                    targetProp = childProp;
                                    break;
                                }
                            }
                        }
                        if (targetProp && targetProp.propertyType === PropertyType.PROPERTY) {
                            var coercedVal = coerceAndValidatePropertyValue(targetProp, pVal, comp, layer);
                            targetProp.setValue(coercedVal);
                            var readBack = readPropertyValueSafe(targetProp);
                            if (!readBack.unreadable) {
                                var reason = "Value read back differed from requested value (possibly clamped or rejected by AE).";
                                if (readBack.valueType === "LAYER_INDEX" && Number(coercedVal) > 0 && Number(readBack.value) === 0) {
                                    reason = "Layer reference dropdown remained unlinked (0 / None) after assignment.";
                                }
                                verifyChecks.push({
                                    field: targetProp.name,
                                    expected: coercedVal,
                                    actual: readBack.value,
                                    reason: reason
                                });
                            }
                        } else {
                            verifyChecks.push({
                                field: pName,
                                expected: pVal,
                                actual: null,
                                passed: false,
                                reason: "Property '" + pName + "' not found or not writable on effect '" + fx.name + "'."
                            });
                        }
                    }
                }
            }

            var propNames = [];
            if (fx.numProperties !== undefined) {
                for (var k = 1; k <= fx.numProperties; k++) {
                    var child = fx.property(k);
                    if (child) {
                        propNames.push(child.name);
                    }
                }
            }

            return {
                index: fx.propertyIndex,
                name: fx.name,
                matchName: fx.matchName,
                properties: propNames,
                verified: buildVerificationBlock(verifyChecks)
            };
        });
    }

    function setEffectProperty(params) {
        return withUndo("Set Effect Property", function () {
            if (!params || (params.effect === undefined || params.effect === null || params.effect === "")) {
                throw new Error("Effect name or index is required for setEffectProperty.");
            }
            if (!params.property) {
                throw new Error("Property name is required for setEffectProperty.");
            }
            if (params.value === undefined) {
                throw new Error("Value is required for setEffectProperty.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var fx = findEffectInLayer(layer, params.effect);

            var propName = String(params.property);
            var targetProp = null;
            try {
                targetProp = fx.property(propName);
            } catch (e) {
                targetProp = null;
            }
            if (!targetProp) {
                for (var i = 1; i <= fx.numProperties; i++) {
                    var p = fx.property(i);
                    if (p && (p.name === propName || p.matchName === propName ||
                        p.name.toLowerCase() === propName.toLowerCase() ||
                        p.matchName.toLowerCase() === propName.toLowerCase())) {
                        targetProp = p;
                        break;
                    }
                }
            }
            if (!targetProp) {
                var avail = [];
                for (var a = 1; a <= fx.numProperties; a++) {
                    var ch = fx.property(a);
                    if (ch) avail.push("'" + ch.name + "'");
                }
                throw new Error("Property '" + propName + "' not found on effect '" + fx.name + "'. Available properties: [" + avail.join(", ") + "]");
            }

            if (targetProp.propertyType !== PropertyType.PROPERTY) {
                throw new Error("Cannot set value on '" + targetProp.name + "': target is a property group, not a writable property.");
            }

            var val = coerceAndValidatePropertyValue(targetProp, params.value, comp, layer);
            targetProp.setValue(val);

            var readInfo = readPropertyValueSafe(targetProp);
            var verifyChecks = [];
            if (!readInfo.unreadable) {
                var propReason = "Effect property read-back differed from requested value (possibly clamped by bit depth or rejected by AE).";
                if (readInfo.valueType === "LAYER_INDEX" && Number(val) > 0 && Number(readInfo.value) === 0) {
                    propReason = "Layer reference dropdown remained unlinked (0 / None) after setValue.";
                }
                verifyChecks.push({
                    field: targetProp.name,
                    expected: val,
                    actual: readInfo.value,
                    reason: propReason
                });
            }

            return {
                effectName: fx.name,
                propertyName: targetProp.name,
                value: readInfo.value,
                valueType: readInfo.valueType,
                verified: buildVerificationBlock(verifyChecks)
            };
        });
    }

    function listLayerEffects(params) {
        var comp = findComp(params ? params.compRef : null);
        var layer = findLayer(comp, params ? params.layerRef : null);
        var fxParade = layer.property("ADBE Effect Parade");
        if (!fxParade) return [];

        var effects = [];
        for (var i = 1; i <= fxParade.numProperties; i++) {
            var fx = fxParade.property(i);
            if (fx) {
                var props = [];
                for (var p = 1; p <= fx.numProperties; p++) {
                    var prop = fx.property(p);
                    if (prop) {
                        var isP = (prop.propertyType === PropertyType.PROPERTY);
                        var readInfo = isP
                            ? readPropertyValueSafe(prop)
                            : { value: null, unreadable: true, valueType: "NO_VALUE" };
                        props.push({
                            name: prop.name,
                            matchName: prop.matchName,
                            type: isP ? "property" : "group",
                            value: readInfo.value,
                            unreadable: readInfo.unreadable,
                            valueType: readInfo.valueType
                        });
                    }
                }
                effects.push({
                    index: fx.propertyIndex,
                    name: fx.name,
                    matchName: fx.matchName,
                    enabled: !!fx.enabled,
                    properties: props
                });
            }
        }
        return effects;
    }

    function applyPreset(params) {
        return withUndo("AE Bridge: ae_apply_preset", function () {
            if (!params || !params.presetPath || typeof params.presetPath !== "string") {
                throw new Error("presetPath is required for ae_apply_preset.");
            }
            var normalizedPath = cleanPath(params.presetPath);
            if (!/\.ffx$/i.test(normalizedPath)) {
                throw new Error("Invalid preset file extension: ae_apply_preset requires an '.ffx' file.");
            }

            var presetFile = new File(normalizedPath);
            if (!presetFile.exists) {
                throw new Error("Preset file does not exist: " + normalizedPath);
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            if (typeof layer.applyPreset !== "function") {
                throw new Error("Layer '" + layer.name + "' does not support applyPreset().");
            }

            var beforeEffects = snapshotLayerEffects(layer);

            // Per AE Scripting Guide, Layer.applyPreset() targets all currently selected layers
            // in the layer's comp (or creates a new solid if none are selected).
            // Isolate selection strictly to the target layer and restore afterwards.
            var prevSelection = [];
            if (comp.numLayers && comp.numLayers > 0) {
                for (var s = 1; s <= comp.numLayers; s++) {
                    var lyr = comp.layer(s);
                    if (lyr) {
                        prevSelection.push({ layer: lyr, selected: !!lyr.selected });
                        try {
                            lyr.selected = false;
                        } catch (e) {}
                    }
                }
            }

            try {
                try {
                    layer.selected = true;
                } catch (e) {}
                layer.applyPreset(presetFile);
            } finally {
                for (var r = 0; r < prevSelection.length; r++) {
                    try {
                        prevSelection[r].layer.selected = prevSelection[r].selected;
                    } catch (e) {}
                }
            }

            var afterEffects = snapshotLayerEffects(layer);

            return {
                applied: true,
                layerId: (layer.id !== undefined && layer.id !== null) ? layer.id : layer.index,
                layerIndex: layer.index,
                layerName: layer.name,
                presetPath: normalizedPath,
                before: {
                    effectCount: beforeEffects.count,
                    effects: beforeEffects.names
                },
                after: {
                    effectCount: afterEffects.count,
                    effects: afterEffects.names
                },
                addedEffectCount: Math.max(0, afterEffects.count - beforeEffects.count)
            };
        });
    }

    function updateEffect(params) {
        return withUndo("AE Bridge: ae_update_effect", function () {
            if (!params || (params.effect === undefined || params.effect === null || params.effect === "")) {
                throw new Error("Effect name, matchName, or 1-based index is required for ae_update_effect.");
            }
            if (params.enabled === undefined && params.name === undefined && params.newIndex === undefined) {
                throw new Error("At least one update field (enabled, name, or newIndex) is required for ae_update_effect.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var fxParade = layer.property("ADBE Effect Parade");
            var fx = findEffectInLayer(layer, params.effect);

            var previousIndex = fx.propertyIndex;
            var previousName = fx.name;
            var previousEnabled = !!fx.enabled;

            // Validate all requested updates BEFORE mutating any properties so a validation
            // error never leaves the effect partially mutated (AE does not roll back undo groups on throw).
            var newName = null;
            if (params.name !== undefined) {
                newName = String(params.name);
                if (newName.length === 0) {
                    throw new Error("Effect name cannot be empty.");
                }
            }

            var targetIndex = null;
            if (params.newIndex !== undefined) {
                targetIndex = Number(params.newIndex);
                if (isNaN(targetIndex) || Math.floor(targetIndex) !== targetIndex ||
                    targetIndex < 1 || targetIndex > fxParade.numProperties) {
                    throw new Error(
                        "newIndex " + params.newIndex + " out of range (1-" + fxParade.numProperties + ") on layer '" + layer.name + "'."
                    );
                }
                if (typeof fx.moveTo !== "function") {
                    throw new Error("Effect '" + fx.name + "' does not support moveTo() reordering.");
                }
            }

            if (params.enabled !== undefined) {
                fx.enabled = Boolean(params.enabled);
            }

            if (newName !== null) {
                fx.name = newName;
            }

            if (targetIndex !== null && targetIndex !== fx.propertyIndex) {
                fx.moveTo(targetIndex);
                // Re-acquire reference because PropertyBase.moveTo() invalidates sibling/moved references in AE
                fx = fxParade.property(targetIndex);
            }

            return {
                name: fx.name,
                matchName: fx.matchName,
                index: fx.propertyIndex,
                enabled: !!fx.enabled,
                previousIndex: previousIndex,
                previousName: previousName,
                previousEnabled: previousEnabled
            };
        });
    }

    function removeEffect(params) {
        return withUndo("Remove Effect", function () {
            if (!params || !params.effect) {
                throw new Error("Effect name or index is required for removeEffect.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var fx = findEffectInLayer(layer, params.effect);
            var fxName = fx.name;
            fx.remove();

            return {
                removed: true,
                name: fxName
            };
        });
    }

    function setEffectPropSafe(fx, names, val) {
        if (!fx) return false;
        for (var i = 0; i < names.length; i++) {
            try {
                var prop = fx.property(names[i]);
                if (prop) {
                    prop.setValue(val);
                    return true;
                }
            } catch (e) {}
        }
        return false;
    }

    function keyScreen(params) {
        return withUndo("AE Bridge: ae_key_screen", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_key_screen.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var fxParade = layer.property("ADBE Effect Parade");
            if (!fxParade) {
                throw new Error("Layer '" + layer.name + "' does not support effects.");
            }

            var rawColor = params.screenColor !== undefined ? params.screenColor : "green";
            var screenRgb = [0.0, 0.694, 0.251]; // broadcast chroma green #00B140
            if (typeof rawColor === "string") {
                var lower = rawColor.toLowerCase();
                if (lower === "green") screenRgb = [0.0, 0.694, 0.251];
                else if (lower === "blue") screenRgb = [0.0, 0.278, 0.733];
                else screenRgb = toColor(rawColor);
            } else {
                screenRgb = toColor(rawColor);
            }

            var keyerFx = null;
            var keyerUsed = null;
            var keyerCandidates = [
                { match: "Keylight 906", label: "Keylight (1.2)" },
                { match: "Keylight (1.2)", label: "Keylight (1.2)" },
                { match: "ADBE Linear Color Key2", label: "Linear Color Key" },
                { match: "ADBE Color Key", label: "Color Key" }
            ];
            for (var k = 0; k < keyerCandidates.length; k++) {
                try {
                    if (fxParade.canAddProperty(keyerCandidates[k].match)) {
                        keyerFx = fxParade.addProperty(keyerCandidates[k].match);
                        if (keyerFx) {
                            keyerUsed = keyerCandidates[k].label;
                            break;
                        }
                    }
                } catch (eK) {}
            }
            if (!keyerFx) {
                throw new Error("No supported chroma keyer effect (Keylight / Linear Color Key / Color Key) is available in this After Effects installation.");
            }

            var screenGain = (params.screenGain !== undefined) ? Number(params.screenGain) : 100;
            var screenBalance = (params.screenBalance !== undefined) ? Number(params.screenBalance) : 50;
            var clipBlack = (params.clipBlack !== undefined) ? Number(params.clipBlack) : 8;
            var clipWhite = (params.clipWhite !== undefined) ? Number(params.clipWhite) : 92;
            var screenShrinkGrow = (params.screenShrinkGrow !== undefined) ? Number(params.screenShrinkGrow) : -0.5;
            var screenSoftness = (params.screenSoftness !== undefined) ? Number(params.screenSoftness) : 0.5;

            if (keyerUsed === "Keylight (1.2)") {
                setEffectPropSafe(keyerFx, ["Screen Colour", "Screen Color", "Keylight 906-0006"], screenRgb);
                setEffectPropSafe(keyerFx, ["Screen Gain", "Keylight 906-0007"], screenGain);
                setEffectPropSafe(keyerFx, ["Screen Balance", "Keylight 906-0008"], screenBalance);
                setEffectPropSafe(keyerFx, ["Clip Black", "Keylight 906-0014"], clipBlack);
                setEffectPropSafe(keyerFx, ["Clip White", "Keylight 906-0015"], clipWhite);
                setEffectPropSafe(keyerFx, ["Screen Shrink/Grow", "Keylight 906-0018"], screenShrinkGrow);
                setEffectPropSafe(keyerFx, ["Screen Softness", "Keylight 906-0019"], screenSoftness);
            } else {
                setEffectPropSafe(keyerFx, ["Key Color", "Color"], screenRgb);
                setEffectPropSafe(keyerFx, ["Matching Tolerance", "Color Tolerance"], Math.max(5, Math.min(100, screenGain * 0.25)));
                setEffectPropSafe(keyerFx, ["Matching Softness", "Edge Feather"], Math.max(0, screenSoftness * 4));
            }

            var appliedEffects = [keyerUsed];

            // Optional Advanced Spill Suppressor
            if (params.despill !== false) {
                try {
                    if (fxParade.canAddProperty("ADBE Spill2")) {
                        var spillFx = fxParade.addProperty("ADBE Spill2");
                        if (spillFx) {
                            setEffectPropSafe(spillFx, ["Key Color", "ADBE Spill2-0002"], screenRgb);
                            appliedEffects.push("Advanced Spill Suppressor");
                        }
                    }
                } catch (eSpill) {}
            }

            // Optional Simple Choker for fine edge cleanup
            if (params.edgeChoke !== undefined && Number(params.edgeChoke) !== 0) {
                try {
                    if (fxParade.canAddProperty("ADBE Simple Choker")) {
                        var chokeFx = fxParade.addProperty("ADBE Simple Choker");
                        if (chokeFx) {
                            setEffectPropSafe(chokeFx, ["Choke Matte", "ADBE Simple Choker-0001"], Number(params.edgeChoke));
                            appliedEffects.push("Simple Choker");
                        }
                    }
                } catch (eChoke) {}
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                keyerUsed: keyerUsed,
                screenColor: screenRgb,
                appliedEffects: appliedEffects,
                settings: {
                    screenGain: screenGain,
                    screenBalance: screenBalance,
                    clipBlack: clipBlack,
                    clipWhite: clipWhite,
                    screenShrinkGrow: screenShrinkGrow,
                    screenSoftness: screenSoftness,
                    despill: params.despill !== false,
                    edgeChoke: params.edgeChoke || 0
                }
            };
        });
    }

    function addLightWrap(params) {
        return withUndo("AE Bridge: ae_add_light_wrap", function () {
            if (!params || !params.foregroundLayerRef || !params.backgroundLayerRef) {
                throw new Error("foregroundLayerRef and backgroundLayerRef are required for ae_add_light_wrap.");
            }
            var comp = findComp(params.compRef);
            var fgLayer = findLayer(comp, params.foregroundLayerRef);
            var bgLayer = findLayer(comp, params.backgroundLayerRef);

            var wrapLayer = bgLayer.duplicate();
            wrapLayer.name = params.name ? String(params.name) : ("LightWrap_" + fgLayer.name);
            wrapLayer.moveBefore(fgLayer);

            if (typeof BlendingMode !== "undefined" && BlendingMode.SCREEN !== undefined) {
                try { wrapLayer.blendingMode = BlendingMode.SCREEN; } catch (eBm) {}
            }

            var intensity = (params.intensity !== undefined) ? Number(params.intensity) : 45;
            try {
                wrapLayer.property("ADBE Transform Group").property("ADBE Opacity").setValue(Math.max(0, Math.min(100, intensity)));
            } catch (eOp) {}

            var fxParade = wrapLayer.property("ADBE Effect Parade");
            var blurRadius = (params.blurRadius !== undefined) ? Number(params.blurRadius) : 35;
            var edgeSoftness = (params.edgeSoftness !== undefined) ? Number(params.edgeSoftness) : 18;
            var applied = [];

            // 1. Pre-blur background spill color
            try {
                var bgBlur = fxParade.addProperty("ADBE Gaussian Blur 2");
                bgBlur.name = "LightWrap BG Blur";
                setEffectPropSafe(bgBlur, ["Blurriness", "ADBE Gaussian Blur 2-0001"], blurRadius);
                setEffectPropSafe(bgBlur, ["Repeat Edge Pixels", "ADBE Gaussian Blur 2-0003"], 1);
                applied.push("BG Blur");
            } catch (eB1) {}

            // 2. Cut inverted alpha hole from foreground silhouette
            try {
                var invMatte = fxParade.addProperty("ADBE Set Matte3");
                invMatte.name = "LightWrap Inverted Matte";
                setEffectPropSafe(invMatte, ["Take Matte From Layer", "ADBE Set Matte3-0001"], fgLayer.index);
                setEffectPropSafe(invMatte, ["Invert Matte", "ADBE Set Matte3-0003"], 1);
                applied.push("Inverted Set Matte");
            } catch (eM1) {}

            // 3. Feather the outer background inward across the silhouette edge
            try {
                var wrapBlur = fxParade.addProperty("ADBE Gaussian Blur 2");
                wrapBlur.name = "LightWrap Edge Feather";
                setEffectPropSafe(wrapBlur, ["Blurriness", "ADBE Gaussian Blur 2-0001"], edgeSoftness);
                applied.push("Edge Feather Blur");
            } catch (eB2) {}

            // 4. Clip strictly inside the foreground silhouette alpha
            try {
                var clipMatte = fxParade.addProperty("ADBE Set Matte3");
                clipMatte.name = "LightWrap Clip To Foreground";
                setEffectPropSafe(clipMatte, ["Take Matte From Layer", "ADBE Set Matte3-0001"], fgLayer.index);
                setEffectPropSafe(clipMatte, ["Invert Matte", "ADBE Set Matte3-0003"], 0);
                applied.push("Clip Set Matte");
            } catch (eM2) {}

            return {
                compId: comp.id,
                compName: comp.name,
                wrapLayerIndex: wrapLayer.index,
                wrapLayerName: wrapLayer.name,
                foregroundLayer: fgLayer.name,
                backgroundLayer: bgLayer.name,
                intensity: intensity,
                blurRadius: blurRadius,
                edgeSoftness: edgeSoftness,
                effectsApplied: applied
            };
        });
    }

    // Register handlers on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_list_installed_effects = listInstalledEffects;
    h.listInstalledEffects = listInstalledEffects;
    h.ae_add_effect = addEffect;
    h.addEffect = addEffect;
    h.ae_set_effect_property = setEffectProperty;
    h.setEffectProperty = setEffectProperty;
    h.ae_list_layer_effects = listLayerEffects;
    h.listLayerEffects = listLayerEffects;
    h.ae_apply_preset = applyPreset;
    h.applyPreset = applyPreset;
    h.ae_update_effect = updateEffect;
    h.updateEffect = updateEffect;
    h.ae_remove_effect = removeEffect;
    h.removeEffect = removeEffect;
    h.ae_key_screen = keyScreen;
    h.keyScreen = keyScreen;
    h.ae_add_light_wrap = addLightWrap;
    h.addLightWrap = addLightWrap;
})();
