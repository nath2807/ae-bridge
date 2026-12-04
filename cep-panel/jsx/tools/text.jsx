// Text & Typography tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading text.jsx");
    }

    function safeRead(fn, fallback) {
        try {
            var val = fn();
            return val !== undefined ? val : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function roundNum(n) {
        return typeof n === "number" ? Math.round(n * 10000) / 10000 : n;
    }

    function safeReadArray(fn) {
        try {
            var arr = fn();
            if (!arr || typeof arr.length !== "number") return null;
            var out = [];
            for (var i = 0; i < arr.length; i++) {
                out.push(roundNum(arr[i]));
            }
            return out;
        } catch (e) {
            return null;
        }
    }

    function justificationToString(justVal) {
        if (justVal === null || justVal === undefined) return null;
        if (typeof ParagraphJustification === "undefined") return String(justVal);
        if (justVal === ParagraphJustification.LEFT_JUSTIFY) return "left";
        if (justVal === ParagraphJustification.CENTER_JUSTIFY) return "center";
        if (justVal === ParagraphJustification.RIGHT_JUSTIFY) return "right";
        if (justVal === ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT) return "fullJustifyLastLineLeft";
        if (justVal === ParagraphJustification.FULL_JUSTIFY_LASTLINE_RIGHT) return "fullJustifyLastLineRight";
        if (justVal === ParagraphJustification.FULL_JUSTIFY_LASTLINE_CENTER) return "fullJustifyLastLineCenter";
        if (justVal === ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL) return "fullJustifyLastLineFull";
        return String(justVal);
    }

    function stringToJustification(str) {
        var key = String(str).toLowerCase().replace(/[\s_-]/g, "");
        if (key === "left" || key === "leftjustify") return ParagraphJustification.LEFT_JUSTIFY;
        if (key === "center" || key === "centerjustify") return ParagraphJustification.CENTER_JUSTIFY;
        if (key === "right" || key === "rightjustify") return ParagraphJustification.RIGHT_JUSTIFY;
        if (key === "fulljustifylastlineleft") return ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT;
        if (key === "fulljustifylastlineright") return ParagraphJustification.FULL_JUSTIFY_LASTLINE_RIGHT;
        if (key === "fulljustifylastlinecenter") return ParagraphJustification.FULL_JUSTIFY_LASTLINE_CENTER;
        if (key === "fulljustifylastlinefull") return ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL;
        throw new Error("Unsupported text justification: " + str);
    }

    function applyCapsOptions(target, allCaps, smallCaps) {
        if (allCaps === undefined && smallCaps === undefined) return;
        if (typeof FontCapsOption !== "undefined") {
            var wantAll = allCaps !== undefined
                ? !!allCaps
                : safeRead(function () { return !!target.allCaps; }, false);
            var wantSmall = smallCaps !== undefined
                ? !!smallCaps
                : safeRead(function () { return !!target.smallCaps; }, false);

            if (allCaps === true && smallCaps === undefined) wantSmall = false;
            if (smallCaps === true && allCaps === undefined) wantAll = false;

            if (wantAll && wantSmall && typeof FontCapsOption.FONT_ALL_SMALL_CAPS !== "undefined") {
                target.fontCapsOption = FontCapsOption.FONT_ALL_SMALL_CAPS;
            } else if (wantAll) {
                target.fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
            } else if (wantSmall) {
                target.fontCapsOption = FontCapsOption.FONT_SMALL_CAPS;
            } else {
                target.fontCapsOption = FontCapsOption.FONT_NORMAL_CAPS;
            }
            return;
        }

        // Pre-AE 24.0: allCaps/smallCaps are read-only on TextDocument.
        throw new Error(
            "unsupported in AE " + app.version + ": setting allCaps/smallCaps requires FontCapsOption (AE 24.0+)"
        );
    }

    function getSourceTextProp(layer) {
        if (!(layer instanceof TextLayer)) {
            throw new Error("Layer '" + layer.name + "' is not a TextLayer.");
        }
        var textPropGroup = layer.property("ADBE Text Properties");
        var sourceTextProp = textPropGroup
            ? textPropGroup.property("ADBE Text Document")
            : layer.property("Source Text");
        if (!sourceTextProp) {
            throw new Error("Unable to access Source Text property on layer '" + layer.name + "'.");
        }
        return sourceTextProp;
    }

    function serializeTextDocument(textDoc) {
        var applyFill = safeRead(function () { return !!textDoc.applyFill; }, false);
        var applyStroke = safeRead(function () { return !!textDoc.applyStroke; }, false);
        var isBoxText = safeRead(function () { return !!textDoc.boxText; }, false);

        return {
            text: safeRead(function () { return String(textDoc.text); }, ""),
            font: safeRead(function () { return textDoc.font; }, null),
            fontSize: safeRead(function () { return textDoc.fontSize; }, null),
            fillColor: applyFill ? safeReadArray(function () { return textDoc.fillColor; }) : null,
            applyFill: applyFill,
            strokeColor: applyStroke ? safeReadArray(function () { return textDoc.strokeColor; }) : null,
            applyStroke: applyStroke,
            strokeWidth: safeRead(function () { return textDoc.strokeWidth; }, 0),
            strokeOverFill: safeRead(function () { return !!textDoc.strokeOverFill; }, false),
            tracking: safeRead(function () { return textDoc.tracking; }, 0),
            leading: safeRead(function () { return textDoc.leading; }, 0),
            autoLeading: safeRead(function () { return !!textDoc.autoLeading; }, true),
            baselineShift: safeRead(function () { return textDoc.baselineShift; }, 0),
            justification: justificationToString(safeRead(function () { return textDoc.justification; }, null)),
            fauxBold: safeRead(function () { return !!textDoc.fauxBold; }, false),
            fauxItalic: safeRead(function () { return !!textDoc.fauxItalic; }, false),
            allCaps: safeRead(function () { return !!textDoc.allCaps; }, false),
            smallCaps: safeRead(function () { return !!textDoc.smallCaps; }, false),
            boxText: isBoxText,
            boxTextSize: isBoxText ? safeReadArray(function () { return textDoc.boxTextSize; }) : null
        };
    }

    function applyCharacterAttributes(target, params, updatedFields) {
        if (params.font !== undefined) {
            target.font = String(params.font);
            updatedFields.push("font");
        }
        if (params.fontSize !== undefined) {
            target.fontSize = Number(params.fontSize);
            updatedFields.push("fontSize");
        }
        if (params.fillColor !== undefined) {
            target.fillColor = toColor(params.fillColor);
            if (params.applyFill === undefined) {
                target.applyFill = true;
            }
            updatedFields.push("fillColor");
        }
        if (params.applyFill !== undefined) {
            target.applyFill = !!params.applyFill;
            updatedFields.push("applyFill");
        }
        if (params.strokeColor !== undefined) {
            target.strokeColor = toColor(params.strokeColor);
            if (params.applyStroke === undefined) {
                target.applyStroke = true;
            }
            updatedFields.push("strokeColor");
        }
        if (params.applyStroke !== undefined) {
            target.applyStroke = !!params.applyStroke;
            updatedFields.push("applyStroke");
        }
        if (params.strokeWidth !== undefined) {
            target.strokeWidth = Number(params.strokeWidth);
            updatedFields.push("strokeWidth");
        }
        if (params.strokeOverFill !== undefined) {
            target.strokeOverFill = !!params.strokeOverFill;
            updatedFields.push("strokeOverFill");
        }
        if (params.tracking !== undefined) {
            target.tracking = Number(params.tracking);
            updatedFields.push("tracking");
        }
        if (params.autoLeading === false) {
            target.autoLeading = false;
            updatedFields.push("autoLeading");
        }
        if (params.leading !== undefined) {
            target.leading = Number(params.leading);
            updatedFields.push("leading");
        }
        if (params.autoLeading === true) {
            target.autoLeading = true;
            updatedFields.push("autoLeading");
        }
        if (params.baselineShift !== undefined) {
            target.baselineShift = Number(params.baselineShift);
            updatedFields.push("baselineShift");
        }
        if (params.fauxBold !== undefined) {
            try {
                target.fauxBold = !!params.fauxBold;
            } catch (eBold) {
                throw new Error(
                    "unsupported in AE " + app.version + ": setting fauxBold requires AE 24.0+ (" + (eBold.message || eBold.toString()) + ")"
                );
            }
            updatedFields.push("fauxBold");
        }
        if (params.fauxItalic !== undefined) {
            try {
                target.fauxItalic = !!params.fauxItalic;
            } catch (eItal) {
                throw new Error(
                    "unsupported in AE " + app.version + ": setting fauxItalic requires AE 24.0+ (" + (eItal.message || eItal.toString()) + ")"
                );
            }
            updatedFields.push("fauxItalic");
        }
        if (params.allCaps !== undefined || params.smallCaps !== undefined) {
            applyCapsOptions(target, params.allCaps, params.smallCaps);
            if (params.allCaps !== undefined) updatedFields.push("allCaps");
            if (params.smallCaps !== undefined) updatedFields.push("smallCaps");
        }
    }

    // 1. ae_get_text_document (read-only)
    function getTextDocument(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_get_text_document.");
        }
        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var sourceTextProp = getSourceTextProp(layer);
        var textDoc = (params.time !== undefined)
            ? sourceTextProp.valueAtTime(Number(params.time), false)
            : sourceTextProp.value;

        var docData = serializeTextDocument(textDoc);
        docData.compId = comp.id;
        docData.compName = comp.name;
        docData.layerIndex = layer.index;
        docData.layerName = layer.name;
        docData.perCharacter3D = safeRead(function () { return !!layer.threeDPerChar; }, false);
        if (params.time !== undefined) {
            docData.time = Number(params.time);
        }
        return docData;
    }

    // 2. ae_update_text (mutating)
    function updateText(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_update_text.");
        }
        app.beginUndoGroup("AE Bridge: ae_update_text");
        try {
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var sourceTextProp = getSourceTextProp(layer);

            var hasTime = (params.time !== undefined);
            var textDoc = hasTime
                ? sourceTextProp.valueAtTime(Number(params.time), false)
                : sourceTextProp.value;

            var updatedFields = [];

            if (params.text !== undefined) {
                textDoc.text = String(params.text);
                updatedFields.push("text");
            }

            applyCharacterAttributes(textDoc, params, updatedFields);

            if (params.justification !== undefined) {
                textDoc.justification = stringToJustification(params.justification);
                updatedFields.push("justification");
            }

            if (params.boxTextSize !== undefined) {
                var isBox = safeRead(function () { return !!textDoc.boxText; }, false);
                if (!isBox) {
                    throw new Error(
                        "Cannot set boxTextSize on point text layer '" + layer.name + "'; only paragraph (box) text layers support boxTextSize."
                    );
                }
                if (!params.boxTextSize || typeof params.boxTextSize !== "object" || typeof params.boxTextSize.length !== "number" || params.boxTextSize.length < 2) {
                    throw new Error("boxTextSize must be a [width, height] array of two positive numbers.");
                }
                textDoc.boxTextSize = [Number(params.boxTextSize[0]), Number(params.boxTextSize[1])];
                updatedFields.push("boxTextSize");
            }

            if (hasTime) {
                sourceTextProp.setValueAtTime(Number(params.time), textDoc);
            } else {
                sourceTextProp.setValue(textDoc);
            }

            if (params.perCharacter3D !== undefined) {
                try {
                    layer.threeDPerChar = !!params.perCharacter3D;
                    updatedFields.push("perCharacter3D");
                } catch (ePc3d) {}
            }

            var updatedDoc = hasTime
                ? sourceTextProp.valueAtTime(Number(params.time), false)
                : sourceTextProp.value;

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                perCharacter3D: safeRead(function () { return !!layer.threeDPerChar; }, false),
                updatedFields: updatedFields,
                document: serializeTextDocument(updatedDoc)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 3. ae_list_fonts (read-only, AE 24.0+)
    function serializeFontObject(fontObj, isMissing) {
        return {
            postScriptName: safeRead(function () { return String(fontObj.postScriptName || ""); }, ""),
            familyName: safeRead(function () { return String(fontObj.familyName || ""); }, ""),
            styleName: safeRead(function () { return String(fontObj.styleName || ""); }, ""),
            fullName: safeRead(function () { return String(fontObj.fullName || ""); }, ""),
            isSubstitute: safeRead(function () { return !!fontObj.isSubstitute; }, false),
            isMissingOrSubstituted: !!isMissing,
            isFromAdobeFonts: safeRead(function () { return !!fontObj.isFromAdobeFonts; }, false),
            technology: safeRead(function () {
                return (fontObj.technology !== undefined && fontObj.technology !== null)
                    ? String(fontObj.technology)
                    : null;
            }, null),
            isVariable: safeRead(function () {
                return !!(fontObj.designAxesData && fontObj.designAxesData.length > 0);
            }, false)
        };
    }

    function listFonts(params) {
        if (typeof app.fonts === "undefined" || !app.fonts) {
            throw new Error("unsupported in AE " + app.version + ": app.fonts requires AE 24.0+");
        }

        var searchLower = (params && params.search) ? String(params.search).toLowerCase() : null;
        var familyLower = (params && params.family) ? String(params.family).toLowerCase() : null;
        var missingOnly = !!(params && params.missingOnly);
        var limit = (params && params.limit !== undefined) ? Number(params.limit) : null;

        var missingRaw = safeRead(function () { return app.fonts.missingOrSubstitutedFonts; }, []);
        if (!missingRaw || typeof missingRaw.length !== "number") {
            missingRaw = [];
        }

        var missingMap = {};
        for (var m = 0; m < missingRaw.length; m++) {
            var mf = missingRaw[m];
            if (mf) {
                var mPs = safeRead(function () { return String(mf.postScriptName || ""); }, "");
                if (mPs) missingMap[mPs] = true;
            }
        }

        var sourceList = [];
        if (missingOnly) {
            for (var k = 0; k < missingRaw.length; k++) {
                if (missingRaw[k]) {
                    sourceList.push({ font: missingRaw[k], missing: true });
                }
            }
        } else {
            var allRaw = safeRead(function () { return app.fonts.allFonts; }, []);
            if (allRaw && typeof allRaw.length === "number") {
                for (var i = 0; i < allRaw.length; i++) {
                    var entry = allRaw[i];
                    if (!entry) continue;
                    // AE 24.0+ app.fonts.allFonts is an Array of family Arrays of FontObject
                    if (entry instanceof Array || (typeof entry.length === "number" && typeof entry.postScriptName === "undefined")) {
                        for (var j = 0; j < entry.length; j++) {
                            var f = entry[j];
                            if (!f) continue;
                            var ps = safeRead(function () { return String(f.postScriptName || ""); }, "");
                            var isSub = safeRead(function () { return !!f.isSubstitute; }, false);
                            sourceList.push({ font: f, missing: !!(isSub || (ps && missingMap[ps])) });
                        }
                    } else {
                        var psSingle = safeRead(function () { return String(entry.postScriptName || ""); }, "");
                        var isSubSingle = safeRead(function () { return !!entry.isSubstitute; }, false);
                        sourceList.push({ font: entry, missing: !!(isSubSingle || (psSingle && missingMap[psSingle])) });
                    }
                }
            }
        }

        var matched = [];
        var totalMatched = 0;
        var truncated = false;

        for (var idx = 0; idx < sourceList.length; idx++) {
            var item = sourceList[idx];
            var serialized = serializeFontObject(item.font, item.missing);

            if (familyLower) {
                if (serialized.familyName.toLowerCase().indexOf(familyLower) === -1) {
                    continue;
                }
            }

            if (searchLower) {
                var inPs = serialized.postScriptName.toLowerCase().indexOf(searchLower) !== -1;
                var inFam = serialized.familyName.toLowerCase().indexOf(searchLower) !== -1;
                var inStyle = serialized.styleName.toLowerCase().indexOf(searchLower) !== -1;
                var inFull = serialized.fullName.toLowerCase().indexOf(searchLower) !== -1;
                if (!inPs && !inFam && !inStyle && !inFull) {
                    continue;
                }
            }

            totalMatched++;
            if (limit !== null && matched.length >= limit) {
                truncated = true;
            } else {
                matched.push(serialized);
            }
        }

        return {
            aeVersion: app.version,
            missingOnly: missingOnly,
            totalMatched: totalMatched,
            returned: matched.length,
            truncated: truncated,
            missingOrSubstitutedCount: missingRaw.length,
            fonts: matched
        };
    }

    // 4. ae_set_text_path (mutating)
    function setTextPath(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_set_text_path.");
        }
        app.beginUndoGroup("AE Bridge: ae_set_text_path");
        try {
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            if (!(layer instanceof TextLayer)) {
                throw new Error("Layer '" + layer.name + "' is not a TextLayer. Text path options are only supported on text layers.");
            }

            var textProps = layer.property("ADBE Text Properties");
            var pathOpts = textProps ? textProps.property("ADBE Text Path Options") : null;
            if (!pathOpts) {
                throw new Error("Unable to access ADBE Text Path Options on layer '" + layer.name + "'.");
            }

            var masks = layer.property("ADBE Mask Parade");
            var numMasks = masks ? masks.numProperties : 0;

            var resolvedMaskIndex = undefined;
            if (params.maskIndex !== undefined && params.maskName !== undefined) {
                throw new Error("Specify either maskIndex or maskName, not both.");
            }
            if (params.maskName !== undefined) {
                var targetMaskName = String(params.maskName);
                var foundIdx = -1;
                if (masks) {
                    for (var mi = 1; mi <= numMasks; mi++) {
                        if (masks.property(mi).name === targetMaskName) {
                            foundIdx = mi;
                            break;
                        }
                    }
                    if (foundIdx === -1) {
                        var targetLower = targetMaskName.toLowerCase();
                        for (var mj = 1; mj <= numMasks; mj++) {
                            if (masks.property(mj).name.toLowerCase() === targetLower) {
                                foundIdx = mj;
                                break;
                            }
                        }
                    }
                }
                if (foundIdx === -1) {
                    throw new Error("Mask named '" + targetMaskName + "' not found on text layer '" + layer.name + "'.");
                }
                resolvedMaskIndex = foundIdx;
            } else if (params.maskIndex !== undefined) {
                var mIdx = Number(params.maskIndex);
                if (mIdx < 0 || (mIdx > 0 && mIdx > numMasks)) {
                    throw new Error(
                        "Mask index " + mIdx + " out of range on text layer '" + layer.name + "' (layer has " + numMasks + " mask(s))."
                    );
                }
                resolvedMaskIndex = mIdx;
            }

            // Set mask path first so path option sub-properties become enabled
            var pathProp = pathOpts.property("ADBE Text Path");
            if (resolvedMaskIndex !== undefined && pathProp) {
                pathProp.setValue(resolvedMaskIndex);
            }

            var revProp = pathOpts.property("ADBE Text Reverse Path");
            if (params.reversePath !== undefined && revProp) {
                revProp.setValue(!!params.reversePath);
            }

            var perpProp = pathOpts.property("ADBE Text Perpendicular To Path");
            if (params.perpendicularToPath !== undefined && perpProp) {
                perpProp.setValue(!!params.perpendicularToPath);
            }

            var forceProp = pathOpts.property("ADBE Text Force Align Path");
            if (params.forceAlignPath !== undefined && forceProp) {
                forceProp.setValue(!!params.forceAlignPath);
            }

            var firstProp = pathOpts.property("ADBE Text First Margin");
            if (params.firstMargin !== undefined && firstProp) {
                firstProp.setValue(Number(params.firstMargin));
            }

            var lastProp = pathOpts.property("ADBE Text Last Margin");
            if (params.lastMargin !== undefined && lastProp) {
                lastProp.setValue(Number(params.lastMargin));
            }

            var currentMaskIdx = safeRead(function () { return pathProp ? Number(pathProp.value) : 0; }, 0);
            var currentMaskName = null;
            if (currentMaskIdx > 0 && masks && currentMaskIdx <= masks.numProperties) {
                currentMaskName = masks.property(currentMaskIdx).name;
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                maskIndex: currentMaskIdx,
                maskName: currentMaskName,
                reversePath: safeRead(function () { return revProp ? !!revProp.value : false; }, false),
                perpendicularToPath: safeRead(function () { return perpProp ? !!perpProp.value : true; }, true),
                forceAlignPath: safeRead(function () { return forceProp ? !!forceProp.value : false; }, false),
                firstMargin: safeRead(function () { return firstProp ? roundNum(firstProp.value) : 0; }, 0),
                lastMargin: safeRead(function () { return lastProp ? roundNum(lastProp.value) : 0; }, 0)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 5. ae_style_text_range (mutating, AE 24.2/24.3+)
    function styleTextRange(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_style_text_range.");
        }
        app.beginUndoGroup("AE Bridge: ae_style_text_range");
        try {
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var sourceTextProp = getSourceTextProp(layer);
            var textDoc = sourceTextProp.value;

            if (typeof textDoc.characterRange !== "function") {
                throw new Error(
                    "unsupported in AE " + app.version + ": TextDocument.characterRange requires AE 24.2+"
                );
            }

            var startIdx = Number(params.startIndex);
            var count = Number(params.count);
            if (isNaN(startIdx) || startIdx < 0 || Math.floor(startIdx) !== startIdx) {
                throw new Error("startIndex must be a non-negative integer.");
            }
            if (isNaN(count) || count <= 0 || Math.floor(count) !== count) {
                throw new Error("count must be a positive integer.");
            }

            var fullText = safeRead(function () { return String(textDoc.text); }, "");
            var endIdx = startIdx + count;
            if (startIdx >= fullText.length || endIdx > fullText.length) {
                throw new Error(
                    "Character range [" + startIdx + ", " + endIdx + ") is out of bounds for text length " + fullText.length + "."
                );
            }

            // AE TextDocument.characterRange(characterStart, signedCharacterEnd) uses exclusive end index.
            var range = textDoc.characterRange(startIdx, endIdx);
            var updatedFields = [];

            if (params.text !== undefined) {
                var replacement = String(params.text);
                range.text = replacement;
                updatedFields.push("text");
                endIdx = startIdx + replacement.length;
                if (endIdx > startIdx) {
                    range = textDoc.characterRange(startIdx, endIdx);
                } else {
                    range = null;
                }
            }

            if (range !== null && endIdx > startIdx) {
                applyCharacterAttributes(range, params, updatedFields);
            }

            sourceTextProp.setValue(textDoc);

            var resultingDoc = sourceTextProp.value;
            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                startIndex: startIdx,
                count: endIdx - startIdx,
                endIndex: endIdx,
                updatedFields: updatedFields,
                resultingText: safeRead(function () { return String(resultingDoc.text); }, "")
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // Register handlers on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_get_text_document = getTextDocument;
    h.getTextDocument = getTextDocument;
    h.ae_update_text = updateText;
    h.updateText = updateText;
    h.ae_list_fonts = listFonts;
    h.listFonts = listFonts;
    h.ae_set_text_path = setTextPath;
    h.setTextPath = setTextPath;
    h.ae_style_text_range = styleTextRange;
    h.styleTextRange = styleTextRange;
})();
