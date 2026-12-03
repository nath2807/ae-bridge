// Essential Graphics, MOGRT Export, and Batch Versioning Tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading templates.jsx");
    }

    // ---- Version & Essential Property Helpers (ES3) ----
    function getAeVersionString() {
        try {
            if (typeof app !== "undefined" && app && app.version !== undefined && app.version !== null) {
                return String(app.version);
            }
        } catch (e) {}
        return "unknown";
    }

    function parseAeVersion(versionStr) {
        var str = String(versionStr || "");
        var match = str.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
        if (!match) return null;
        return {
            major: parseInt(match[1], 10),
            minor: match[2] ? parseInt(match[2], 10) : 0,
            patch: match[3] ? parseInt(match[3], 10) : 0
        };
    }

    function isAeVersionAtLeast(minMajor, minMinor) {
        var parsed = parseAeVersion(getAeVersionString());
        if (!parsed) return true;
        if (parsed.major !== minMajor) return parsed.major > minMajor;
        return parsed.minor >= (minMinor || 0);
    }

    function isPropertyLeaf(prop) {
        if (!prop) return false;
        if (typeof PropertyType !== "undefined" && typeof prop.propertyType !== "undefined") {
            return prop.propertyType === PropertyType.PROPERTY;
        }
        return typeof prop.numProperties === "undefined" || typeof prop.setValue === "function";
    }

    function getPropertyValueTypeName(prop) {
        if (!prop || typeof prop.propertyValueType === "undefined") return "UNKNOWN";
        var pvt = prop.propertyValueType;
        if (typeof PropertyValueType !== "undefined") {
            if (pvt === PropertyValueType.NO_VALUE) return "NO_VALUE";
            if (pvt === PropertyValueType.ThreeD_SPATIAL) return "ThreeD_SPATIAL";
            if (pvt === PropertyValueType.ThreeD) return "ThreeD";
            if (pvt === PropertyValueType.TwoD_SPATIAL) return "TwoD_SPATIAL";
            if (pvt === PropertyValueType.TwoD) return "TwoD";
            if (pvt === PropertyValueType.OneD) return "OneD";
            if (pvt === PropertyValueType.COLOR) return "COLOR";
            if (pvt === PropertyValueType.CUSTOM_VALUE) return "CUSTOM_VALUE";
            if (pvt === PropertyValueType.MARKER) return "MARKER";
            if (pvt === PropertyValueType.LAYER_INDEX) return "LAYER_INDEX";
            if (pvt === PropertyValueType.MASK_INDEX) return "MASK_INDEX";
            if (pvt === PropertyValueType.SHAPE) return "SHAPE";
            if (pvt === PropertyValueType.TEXT_DOCUMENT) return "TEXT_DOCUMENT";
        }
        return String(pvt);
    }

    function extractEssentialValue(prop, valueType) {
        if (!prop) return null;
        if (valueType === "NO_VALUE" || valueType === "CUSTOM_VALUE") {
            return null;
        }
        try {
            var val = prop.value;
            if (val === undefined || val === null) return null;
            if (typeof val === "number" || typeof val === "string" || typeof val === "boolean") {
                return val;
            }
            if (val instanceof Array) {
                var arr = [];
                for (var i = 0; i < val.length; i++) {
                    arr.push(typeof val[i] === "number" ? Math.round(val[i] * 10000) / 10000 : val[i]);
                }
                return arr;
            }
            if (typeof val === "object" && typeof val.text === "string") {
                return val.text;
            }
            if (typeof val === "object" && typeof val.comment === "string") {
                return val.comment;
            }
            return null;
        } catch (e) {
            return null;
        }
    }

    function safeCanSetAlternateSource(prop) {
        try {
            return !!prop.canSetAlternateSource;
        } catch (e) {
            return false;
        }
    }

    function extractEssentialSourceInfo(prop) {
        var info = {
            sourceLayerName: null,
            sourcePropertyName: null
        };
        if (!prop || !isAeVersionAtLeast(22, 0)) {
            return info;
        }
        try {
            var epSource = prop.essentialPropertySource;
            if (!epSource) return info;

            var isLayerSource = false;
            if (typeof Layer !== "undefined" && epSource instanceof Layer) {
                isLayerSource = true;
            } else if (typeof AVLayer !== "undefined" && epSource instanceof AVLayer) {
                isLayerSource = true;
            } else if (typeof epSource.propertyDepth === "number" && epSource.propertyDepth === 0 && typeof epSource.index === "number") {
                isLayerSource = true;
            } else if (typeof epSource.containingComp !== "undefined") {
                isLayerSource = true;
            }

            if (isLayerSource) {
                info.sourceLayerName = epSource.name !== undefined ? String(epSource.name) : null;
                info.sourcePropertyName = null;
            } else {
                info.sourcePropertyName = epSource.name !== undefined ? String(epSource.name) : null;
                var ownerLayer = null;
                try {
                    if (typeof epSource.propertyGroup === "function" && typeof epSource.propertyDepth === "number" && epSource.propertyDepth > 0) {
                        ownerLayer = epSource.propertyGroup(epSource.propertyDepth);
                    }
                } catch (ePg) {}

                if (!ownerLayer) {
                    var cur = epSource;
                    var guard = 0;
                    while (cur && cur.parentProperty && guard < 32) {
                        cur = cur.parentProperty;
                        guard++;
                    }
                    if (cur && cur !== epSource) {
                        ownerLayer = cur;
                    }
                }

                if (ownerLayer && ownerLayer.name !== undefined) {
                    info.sourceLayerName = String(ownerLayer.name);
                }
            }
        } catch (eEps) {
            info.sourceLayerName = null;
            info.sourcePropertyName = null;
        }
        return info;
    }

    function getEssentialPropertiesGroup(layer) {
        if (!layer) {
            throw new Error("Target layer is required.");
        }
        if (typeof AVLayer !== "undefined" && !(layer instanceof AVLayer)) {
            throw new Error("Layer '" + layer.name + "' is not a precomp AVLayer (Essential Properties only exist on precomp layers).");
        }
        if (typeof CompItem !== "undefined" && (!layer.source || !(layer.source instanceof CompItem))) {
            throw new Error("Layer '" + layer.name + "' is not a precomp layer (layer.source is not a CompItem).");
        }

        var overrides = null;
        try {
            overrides = layer.property("ADBE Layer Overrides");
        } catch (e1) {
            overrides = null;
        }
        if (!overrides) {
            try {
                overrides = layer.property("Essential Properties");
            } catch (e2) {
                overrides = null;
            }
        }
        return overrides;
    }

    function describeEssentialProperty(prop, indexVal, groupName) {
        var valueType = getPropertyValueTypeName(prop);
        var unreadable = (valueType === "NO_VALUE" || valueType === "CUSTOM_VALUE");
        var sourceInfo = extractEssentialSourceInfo(prop);
        var canSetExpr = false;
        var hasExpr = false;
        var exprText = "";
        var exprEnabled = false;
        try {
            canSetExpr = !!prop.canSetExpression;
            hasExpr = !!prop.hasExpression;
            if (canSetExpr && prop.expression !== undefined && prop.expression !== null) {
                exprText = String(prop.expression);
            }
            if (canSetExpr) {
                exprEnabled = !!prop.expressionEnabled;
            }
        } catch (eExpr) {}

        var altSourceInfo = null;
        if (isAeVersionAtLeast(22, 0)) {
            try {
                if (prop.alternateSource) {
                    altSourceInfo = {
                        itemId: prop.alternateSource.id !== undefined ? prop.alternateSource.id : null,
                        itemName: prop.alternateSource.name !== undefined ? String(prop.alternateSource.name) : null
                    };
                }
            } catch (eAltSrc) {}
        }

        var entry = {
            index: indexVal,
            name: String(prop.name),
            matchName: String(prop.matchName || ""),
            value: extractEssentialValue(prop, valueType),
            valueType: valueType,
            unreadable: unreadable,
            isModified: !!prop.isModified,
            canSetAlternateSource: safeCanSetAlternateSource(prop),
            alternateSource: altSourceInfo,
            sourceLayerName: sourceInfo.sourceLayerName,
            sourcePropertyName: sourceInfo.sourcePropertyName,
            canSetExpression: canSetExpr,
            hasExpression: hasExpr,
            expression: exprText,
            expressionEnabled: exprEnabled
        };
        if (groupName) {
            entry.group = groupName;
        }
        return entry;
    }

    function collectEssentialProperties(group, results, groupName) {
        if (!group || !group.numProperties) return;
        for (var i = 1; i <= group.numProperties; i++) {
            var child = group.property(i);
            if (!child) continue;
            if (isPropertyLeaf(child)) {
                var propIdx = (typeof child.propertyIndex === "number" && !groupName) ? child.propertyIndex : i;
                results.push({
                    prop: child,
                    index: propIdx,
                    group: groupName || null
                });
            } else if (child.numProperties && child.numProperties > 0) {
                var nextGroup = groupName ? (groupName + " > " + child.name) : String(child.name);
                collectEssentialProperties(child, results, nextGroup);
            }
        }
    }

    // 1. ae_add_to_essential_graphics
    function addToEssentialGraphics(params) {
        return withUndo("AE Bridge: ae_add_to_essential_graphics", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_add_to_essential_graphics.");
            }

            var hasPath = (params.path !== undefined && params.path !== null &&
                !(typeof params.path === "string" && params.path === "") &&
                !((params.path instanceof Array) && params.path.length === 0));

            if (params.mediaReplacement === false && !hasPath) {
                throw new Error("Property path is required for ae_add_to_essential_graphics when mediaReplacement is false.");
            }

            var isMediaReplacement = (params.mediaReplacement === true) || !hasPath;
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            // Validate templateName guard before mutating
            var wantsTemplateName = (params.templateName !== undefined && params.templateName !== null && String(params.templateName) !== "");
            if (wantsTemplateName) {
                if (!isAeVersionAtLeast(15, 0) || typeof comp.motionGraphicsTemplateName === "undefined") {
                    throw new Error("unsupported in AE " + getAeVersionString() + ": motionGraphicsTemplateName requires AE 15.0+");
                }
            }

            var result;
            if (isMediaReplacement) {
                // AE 18.0+ Essential Graphics Media Replacement (AVLayer)
                if (!isAeVersionAtLeast(18, 0)) {
                    throw new Error("unsupported in AE " + getAeVersionString() + ": Essential Graphics media replacement requires AE 18.0+");
                }
                if (typeof AVLayer !== "undefined" && !(layer instanceof AVLayer)) {
                    throw new Error("Layer '" + layer.name + "' is not an AVLayer and cannot be added as an Essential Graphics media replacement dropzone.");
                }
                if (typeof layer.addToMotionGraphicsTemplateAs !== "function" && typeof layer.addToMotionGraphicsTemplate !== "function") {
                    throw new Error("unsupported in AE " + getAeVersionString() + ": Essential Graphics media replacement requires AE 18.0+");
                }
                if (typeof layer.canAddToMotionGraphicsTemplate === "function") {
                    if (!layer.canAddToMotionGraphicsTemplate(comp)) {
                        throw new Error("Layer '" + layer.name + "' cannot be added as an Essential Graphics media replacement dropzone in comp '" + comp.name + "'.");
                    }
                }

                var mediaLabel = params.label ? String(params.label) : String(layer.name);
                var mediaAdded;
                if (typeof layer.addToMotionGraphicsTemplateAs === "function") {
                    mediaAdded = layer.addToMotionGraphicsTemplateAs(comp, mediaLabel);
                } else {
                    mediaAdded = layer.addToMotionGraphicsTemplate(comp);
                }
                if (mediaAdded === false) {
                    throw new Error("Failed to add layer '" + layer.name + "' as an Essential Graphics media replacement dropzone in comp '" + comp.name + "'.");
                }

                result = {
                    added: true,
                    kind: "mediaReplacement",
                    mediaReplacement: true,
                    property: null,
                    matchName: layer.matchName ? String(layer.matchName) : "ADBE AV Layer",
                    label: mediaLabel,
                    layerIndex: layer.index,
                    layerName: layer.name,
                    compId: comp.id,
                    compName: comp.name
                };
            } else {
                var prop = resolveProperty(layer, params.path);
                var label = params.label ? String(params.label) : prop.name;

                if (typeof prop.canAddToMotionGraphicsTemplate === "function") {
                    if (!prop.canAddToMotionGraphicsTemplate(comp)) {
                        throw new Error("Property '" + prop.name + "' cannot be added to Essential Graphics for comp '" + comp.name + "'.");
                    }
                }

                var propAdded;
                if (typeof prop.addToMotionGraphicsTemplateAs === "function") {
                    propAdded = prop.addToMotionGraphicsTemplateAs(comp, label);
                } else if (typeof prop.addToMotionGraphicsTemplate === "function") {
                    propAdded = prop.addToMotionGraphicsTemplate(comp);
                } else {
                    throw new Error("Motion Graphics Template API (addToMotionGraphicsTemplate) is not available in this version of After Effects.");
                }
                if (propAdded === false) {
                    throw new Error("Failed to add property '" + prop.name + "' to Essential Graphics for comp '" + comp.name + "'.");
                }

                result = {
                    added: true,
                    kind: "property",
                    mediaReplacement: false,
                    property: prop.name,
                    matchName: prop.matchName,
                    label: label,
                    layerIndex: layer.index,
                    layerName: layer.name,
                    compId: comp.id,
                    compName: comp.name
                };
            }

            if (wantsTemplateName) {
                comp.motionGraphicsTemplateName = String(params.templateName);
                result.templateName = String(comp.motionGraphicsTemplateName);
            } else if (typeof comp.motionGraphicsTemplateName === "string") {
                result.templateName = comp.motionGraphicsTemplateName;
            } else {
                result.templateName = null;
            }

            return result;
        });
    }

    // 1b. ae_list_essential_properties (read-only)
    function listEssentialProperties(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_list_essential_properties.");
        }

        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var overrides = getEssentialPropertiesGroup(layer);

        var items = [];
        if (overrides && overrides.numProperties) {
            var collected = [];
            collectEssentialProperties(overrides, collected, null);
            for (var i = 0; i < collected.length; i++) {
                var c = collected[i];
                items.push(describeEssentialProperty(c.prop, c.index, c.group));
            }
        }

        return {
            compId: comp.id,
            compName: comp.name,
            layerIndex: layer.index,
            layerName: layer.name,
            sourceCompId: (layer.source && layer.source.id !== undefined) ? layer.source.id : null,
            sourceCompName: (layer.source && layer.source.name !== undefined) ? String(layer.source.name) : null,
            aeVersion: getAeVersionString(),
            essentialPropertySourceSupported: isAeVersionAtLeast(22, 0),
            count: items.length,
            properties: items
        };
    }

    // 1c. ae_set_essential_property
    function setEssentialProperty(params) {
        return withUndo("AE Bridge: ae_set_essential_property", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_set_essential_property.");
            }
            var hasIndex = (params.propertyIndex !== undefined && params.propertyIndex !== null && params.propertyIndex !== "");
            var hasName = (params.propertyName !== undefined && params.propertyName !== null && String(params.propertyName) !== "");
            if (!hasIndex && !hasName) {
                throw new Error("Must specify either propertyIndex or propertyName for ae_set_essential_property.");
            }

            var hasValue = (params.value !== undefined);
            var hasExpression = (params.expression !== undefined);
            var hasExpressionEnabled = (params.expressionEnabled !== undefined);
            var hasAlternateSource = (params.alternateSource !== undefined && params.alternateSource !== null);
            if (!hasValue && !hasExpression && !hasExpressionEnabled && !hasAlternateSource) {
                throw new Error("Must specify at least one of value, expression, expressionEnabled, or alternateSource.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var overrides = getEssentialPropertiesGroup(layer);
            if (!overrides || !overrides.numProperties) {
                throw new Error("Layer '" + layer.name + "' has no Essential Properties (ADBE Layer Overrides is empty or unavailable).");
            }

            var targetProp = null;
            var resolvedIndex = null;
            var resolvedGroup = null;

            if (hasIndex) {
                var idx = Number(params.propertyIndex);
                if (idx < 1 || idx > overrides.numProperties) {
                    throw new Error("Essential Property index " + idx + " out of range (1-" + overrides.numProperties + ") on layer '" + layer.name + "'.");
                }
                var byIdx = overrides.property(idx);
                if (!byIdx) {
                    throw new Error("Essential Property at index " + idx + " not found on layer '" + layer.name + "'.");
                }
                if (!isPropertyLeaf(byIdx)) {
                    throw new Error("Essential Property at index " + idx + " ('" + byIdx.name + "') is a group, not an editable property.");
                }
                targetProp = byIdx;
                resolvedIndex = idx;
            } else {
                var targetName = String(params.propertyName);
                var targetLower = targetName.toLowerCase();
                var collected = [];
                collectEssentialProperties(overrides, collected, null);

                // Pass 1: exact name or matchName match
                for (var i = 0; i < collected.length; i++) {
                    if (collected[i].prop.name === targetName || collected[i].prop.matchName === targetName) {
                        targetProp = collected[i].prop;
                        resolvedIndex = collected[i].index;
                        resolvedGroup = collected[i].group;
                        break;
                    }
                }
                // Pass 2: case-insensitive match
                if (!targetProp) {
                    for (var j = 0; j < collected.length; j++) {
                        var pName = String(collected[j].prop.name || "").toLowerCase();
                        var pMatch = String(collected[j].prop.matchName || "").toLowerCase();
                        if (pName === targetLower || pMatch === targetLower) {
                            targetProp = collected[j].prop;
                            resolvedIndex = collected[j].index;
                            resolvedGroup = collected[j].group;
                            break;
                        }
                    }
                }

                if (!targetProp) {
                    var available = [];
                    for (var k = 0; k < collected.length; k++) {
                        available.push("'" + collected[k].prop.name + "'");
                    }
                    throw new Error("Essential Property named '" + targetName + "' not found on layer '" + layer.name + "'. Available: [" + available.join(", ") + "]");
                }
            }

            var valueType = getPropertyValueTypeName(targetProp);

            // Pre-validate all requested mutations before applying any
            var newSourceItem = null;
            if (hasAlternateSource) {
                if (!isAeVersionAtLeast(22, 0)) {
                    throw new Error("unsupported in AE " + getAeVersionString() + ": Essential Property setAlternateSource requires AE 22.0+");
                }
                if (typeof targetProp.canSetAlternateSource === "boolean" && !targetProp.canSetAlternateSource) {
                    throw new Error("Essential Property '" + targetProp.name + "' does not support alternate media sources (canSetAlternateSource is false).");
                }
                if (typeof targetProp.setAlternateSource !== "function") {
                    throw new Error("unsupported in AE " + getAeVersionString() + ": Essential Property setAlternateSource requires AE 22.0+");
                }
                if (!safeCanSetAlternateSource(targetProp)) {
                    throw new Error("Essential Property '" + targetProp.name + "' does not support alternate media sources (canSetAlternateSource is false).");
                }
                newSourceItem = findItem(params.alternateSource);
                if (typeof FolderItem !== "undefined" && newSourceItem instanceof FolderItem) {
                    throw new Error("Alternate source must be a FootageItem or CompItem, not FolderItem '" + newSourceItem.name + "'.");
                }
            }

            if (hasValue) {
                if (valueType === "NO_VALUE" || valueType === "CUSTOM_VALUE") {
                    throw new Error("Cannot set static value on Essential Property '" + targetProp.name + "' (valueType: " + valueType + "). Use alternateSource for media replacement properties.");
                }
            }

            if (hasExpression || hasExpressionEnabled) {
                if (!targetProp.canSetExpression) {
                    throw new Error("Essential Property '" + targetProp.name + "' does not support expressions.");
                }
            }

            // Apply mutations
            var appliedAltSource = null;
            if (newSourceItem) {
                targetProp.setAlternateSource(newSourceItem);
                appliedAltSource = {
                    itemId: newSourceItem.id !== undefined ? newSourceItem.id : null,
                    itemName: newSourceItem.name !== undefined ? String(newSourceItem.name) : null
                };
            }

            if (hasValue) {
                var val = params.value;
                if (valueType === "TEXT_DOCUMENT" && typeof val === "string") {
                    var existingDoc = null;
                    try {
                        existingDoc = targetProp.value;
                    } catch (eDoc) {
                        existingDoc = null;
                    }
                    if (existingDoc && typeof existingDoc === "object" && typeof existingDoc.text !== "undefined") {
                        existingDoc.text = val;
                        targetProp.setValue(existingDoc);
                    } else {
                        targetProp.setValue(val);
                    }
                } else {
                    if (typeof val === "string" && val.charAt(0) === "#") {
                        val = toColor(val);
                    } else if (valueType === "COLOR" && typeof val !== "number") {
                        val = toColor(val);
                    }
                    targetProp.setValue(val);
                }
            }

            if (hasExpression) {
                targetProp.expression = String(params.expression);
            }
            if (hasExpressionEnabled) {
                targetProp.expressionEnabled = !!params.expressionEnabled;
            }

            var updatedDesc = describeEssentialProperty(targetProp, resolvedIndex, resolvedGroup);
            updatedDesc.updated = true;
            updatedDesc.compId = comp.id;
            updatedDesc.compName = comp.name;
            updatedDesc.layerIndex = layer.index;
            updatedDesc.layerName = layer.name;
            if (appliedAltSource) {
                updatedDesc.alternateSource = appliedAltSource;
            }
            return updatedDesc;
        });
    }

    // 2. ae_export_mogrt
    function exportMogrt(params) {
        if (!params || !params.outputPath) {
            throw new Error("outputPath parameter is required for ae_export_mogrt.");
        }

        var comp = findComp(params.compRef);
        var targetFile = new File(cleanPath(params.outputPath));

        if (targetFile.parent && !targetFile.parent.exists) {
            targetFile.parent.create();
        }

        if (typeof comp.exportAsMotionGraphicsTemplate !== "function") {
            throw new Error("exportAsMotionGraphicsTemplate is not supported in this version of After Effects.");
        }

        // Export MOGRT (true = overwrite existing)
        comp.exportAsMotionGraphicsTemplate(true, targetFile);

        return {
            exported: true,
            path: cleanPath(targetFile.fsName),
            compName: comp.name,
            compId: comp.id
        };
    }

    // 3. ae_replace_text_batch
    function replaceTextBatch(params) {
        return withUndo("Batch Replace Text", function () {
            if (!params || !params.replacements || !params.replacements.length) {
                throw new Error("replacements array is required for ae_replace_text_batch.");
            }

            var comp = findComp(params.compRef);
            var updated = [];

            for (var i = 0; i < params.replacements.length; i++) {
                var item = params.replacements[i];
                var layer = findLayer(comp, item.layerRef);

                var sourceTextProp = null;
                try {
                    sourceTextProp = layer.property("Text").property("Source Text");
                } catch (eT) {
                    throw new Error("Layer '" + layer.name + "' is not a text layer or has no Source Text property.");
                }

                if (sourceTextProp) {
                    var doc = sourceTextProp.value;
                    doc.text = String(item.text);
                    sourceTextProp.setValue(doc);

                    updated.push({
                        layerIndex: layer.index,
                        layerName: layer.name,
                        newText: item.text
                    });
                }
            }

            return {
                updated: true,
                count: updated.length,
                compName: comp.name,
                items: updated
            };
        });
    }

    // 4. ae_generate_versions
    function generateVersions(params) {
        return withUndo("Data-Driven Version Generation", function () {
            if (!params || !params.rows || !params.rows.length) {
                throw new Error("rows array is required for ae_generate_versions.");
            }

            var origComp = findComp(params.compRef);
            var versionsFolder = findFolder("Versions — " + origComp.name, true);
            var results = [];

            for (var r = 0; r < params.rows.length; r++) {
                var row = params.rows[r];
                var suffix = row.suffix ? String(row.suffix) : ("v" + (r + 1));
                var dupComp = origComp.duplicate();
                dupComp.name = origComp.name + "_" + suffix;
                dupComp.parentFolder = versionsFolder;

                var changesApplied = [];

                // 1. Apply Text Replacements
                if (row.texts) {
                    for (var lName in row.texts) {
                        if (!row.texts.hasOwnProperty(lName)) continue;
                        try {
                            var tLayer = findLayer(dupComp, { layerName: lName });
                            var stProp = tLayer.property("Text").property("Source Text");
                            var doc = stProp.value;
                            doc.text = String(row.texts[lName]);
                            stProp.setValue(doc);
                            changesApplied.push("Text '" + lName + "' -> '" + row.texts[lName] + "'");
                        } catch (eTxtRow) {}
                    }
                }

                // 2. Apply Color Overrides
                if (row.colors) {
                    for (var cName in row.colors) {
                        if (!row.colors.hasOwnProperty(cName)) continue;
                        try {
                            var cLayer = findLayer(dupComp, { layerName: cName });
                            var newRgb = toColor(row.colors[cName]);

                            if (getLayerType(cLayer) === "text") {
                                var stProp2 = cLayer.property("Text").property("Source Text");
                                var doc2 = stProp2.value;
                                doc2.fillColor = newRgb;
                                doc2.applyFill = true;
                                stProp2.setValue(doc2);
                                changesApplied.push("Color '" + cName + "' -> text fill");
                            } else if (cLayer.source && cLayer.source.mainSource && cLayer.source.mainSource instanceof SolidSource) {
                                cLayer.source.mainSource.color = newRgb;
                                changesApplied.push("Color '" + cName + "' -> solid color");
                            }
                        } catch (eClrRow) {}
                    }
                }

                results.push({
                    suffix: suffix,
                    compId: dupComp.id,
                    compName: dupComp.name,
                    changes: changesApplied
                });
            }

            return {
                folder: versionsFolder.name,
                folderId: versionsFolder.id,
                totalGenerated: results.length,
                versions: results
            };
        });
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_add_to_essential_graphics = addToEssentialGraphics;
    h.addToEssentialGraphics = addToEssentialGraphics;
    h.ae_list_essential_properties = listEssentialProperties;
    h.listEssentialProperties = listEssentialProperties;
    h.ae_set_essential_property = setEssentialProperty;
    h.setEssentialProperty = setEssentialProperty;
    h.ae_export_mogrt = exportMogrt;
    h.exportMogrt = exportMogrt;
    h.ae_replace_text_batch = replaceTextBatch;
    h.replaceTextBatch = replaceTextBatch;
    h.ae_generate_versions = generateVersions;
    h.generateVersions = generateVersions;
})();
