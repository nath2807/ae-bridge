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
                properties: propNames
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

            return {
                effectName: fx.name,
                propertyName: targetProp.name,
                value: readInfo.value,
                valueType: readInfo.valueType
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
})();
