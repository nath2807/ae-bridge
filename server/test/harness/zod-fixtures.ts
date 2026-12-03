import { z } from "zod";
import { TOOL_MODULES } from "../../src/tools/registry.js";

export interface RegisteredToolRecord {
  name: string;
  description: string;
  moduleName: string;
  tag: string;
  schemaShape: Record<string, z.ZodTypeAny>;
  zodObject: z.ZodObject<Record<string, z.ZodTypeAny>>;
  callback: (...args: any[]) => Promise<any> | any;
}

function isZodType(val: unknown): val is z.ZodTypeAny {
  return typeof val === "object" && val !== null && "_def" in (val as Record<string, unknown>);
}

function isSchemaShape(val: unknown): val is Record<string, z.ZodTypeAny> {
  if (typeof val !== "object" || val === null || Array.isArray(val) || isZodType(val)) {
    return false;
  }
  const entries = Object.values(val as Record<string, unknown>);
  return entries.every((v) => isZodType(v));
}

/**
 * Dynamically enumerates every MCP tool registered across TOOL_MODULES,
 * capturing its raw Zod parameter shape and real callback.
 */
export function collectRegisteredTools(): RegisteredToolRecord[] {
  const tools: RegisteredToolRecord[] = [];

  for (const mod of TOOL_MODULES) {
    const captureServer: any = {
      tool: (name: string, ...rest: any[]) => {
        let description = "";
        let schemaShape: Record<string, z.ZodTypeAny> = {};
        let callback: (...args: any[]) => any = () => {
          throw new Error(`No callback captured for tool '${name}'`);
        };

        // McpServer.tool supports overloads:
        // (name, cb)
        // (name, desc, cb)
        // (name, schemaShape, cb)
        // (name, desc, schemaShape, cb)
        // (name, desc, schemaShape, annotations, cb)
        if (rest.length > 0 && typeof rest[rest.length - 1] === "function") {
          callback = rest[rest.length - 1];
        }

        for (let i = 0; i < rest.length - 1; i++) {
          const arg = rest[i];
          if (typeof arg === "string" && description === "") {
            description = arg;
          } else if (isSchemaShape(arg) && Object.keys(schemaShape).length === 0) {
            schemaShape = arg;
          }
        }

        tools.push({
          name,
          description,
          moduleName: mod.name,
          tag: mod.tag,
          schemaShape,
          zodObject: z.object(schemaShape),
          callback
        });
      }
    };

    mod.register(captureServer);
  }

  return tools;
}

export function isOptionalOrDefault(schema: z.ZodTypeAny): boolean {
  const typeName = (schema._def as any)?.typeName;
  if (typeName === "ZodOptional" || typeName === "ZodDefault") {
    return true;
  }
  if (typeName === "ZodEffects") {
    return isOptionalOrDefault((schema._def as any).schema);
  }
  return false;
}

export function unwrapSchema(schema: z.ZodTypeAny): z.ZodTypeAny {
  let current: any = schema;
  for (let i = 0; i < 12; i++) {
    const typeName = current?._def?.typeName;
    if (
      typeName === "ZodOptional" ||
      typeName === "ZodNullable" ||
      typeName === "ZodDefault" ||
      typeName === "ZodCatch" ||
      typeName === "ZodReadonly" ||
      typeName === "ZodBranded"
    ) {
      current = current._def.innerType ?? current._def.type;
    } else if (typeName === "ZodEffects") {
      current = current._def.schema;
    } else if (typeName === "ZodPipeline") {
      current = current._def.in;
    } else {
      break;
    }
  }
  return current;
}

function generateValidString(def: any, keyHint: string): string {
  const checks: any[] = Array.isArray(def.checks) ? def.checks : [];

  const regexCheck = checks.find((c) => c.kind === "regex");
  if (regexCheck?.regex instanceof RegExp) {
    const candidates = [
      "#3B82F6",
      "#FF0000",
      "test_id_1",
      "testValue",
      "16:9",
      "00:00:01:00",
      "1920x1080",
      "v1",
      "a"
    ];
    for (const candidate of candidates) {
      if (regexCheck.regex.test(candidate)) {
        return candidate;
      }
    }
  }

  if (checks.some((c) => c.kind === "email")) return "test@example.com";
  if (checks.some((c) => c.kind === "url")) return "https://example.com/asset";
  if (checks.some((c) => c.kind === "uuid")) return "123e4567-e89b-12d3-a456-426614174000";

  let val = keyHint.toLowerCase().includes("color") ? "#3B82F6" : "test_value";

  const minCheck = checks.find((c) => c.kind === "min" || c.kind === "length");
  if (minCheck && typeof minCheck.value === "number" && val.length < minCheck.value) {
    val = val.padEnd(minCheck.value, "a");
  }

  const maxCheck = checks.find((c) => c.kind === "max" || c.kind === "length");
  if (maxCheck && typeof maxCheck.value === "number" && val.length > maxCheck.value) {
    val = val.slice(0, maxCheck.value);
  }

  return val;
}

function generateValidNumber(def: any): number {
  const checks: any[] = Array.isArray(def.checks) ? def.checks : [];
  const isInt = checks.some((c) => c.kind === "int");

  let minVal = -Infinity;
  let minInclusive = true;
  let maxVal = Infinity;
  let maxInclusive = true;

  for (const c of checks) {
    if (c.kind === "min" && typeof c.value === "number") {
      if (c.value > minVal || (c.value === minVal && !c.inclusive)) {
        minVal = c.value;
        minInclusive = c.inclusive !== false;
      }
    }
    if (c.kind === "max" && typeof c.value === "number") {
      if (c.value < maxVal || (c.value === maxVal && !c.inclusive)) {
        maxVal = c.value;
        maxInclusive = c.inclusive !== false;
      }
    }
  }

  let val = 1;
  const eps = isInt ? 1 : 0.5;

  if (val < minVal || (!minInclusive && val <= minVal)) {
    val = minInclusive ? minVal : minVal + eps;
  }
  if (val > maxVal || (!maxInclusive && val >= maxVal)) {
    if (Number.isFinite(minVal)) {
      val = (minVal + maxVal) / 2;
    } else {
      val = maxInclusive ? maxVal : maxVal - eps;
    }
  }

  if (isInt) {
    val = Math.round(val);
    if (val < minVal || (!minInclusive && val <= minVal)) {
      val = minInclusive ? Math.ceil(minVal) : Math.floor(minVal) + 1;
    }
    if (val > maxVal || (!maxInclusive && val >= maxVal)) {
      val = maxInclusive ? Math.floor(maxVal) : Math.ceil(maxVal) - 1;
    }
  }

  return val;
}

/**
 * Generates a minimal valid value conforming to an arbitrary Zod schema.
 */
export function generateValidValue(
  schema: z.ZodTypeAny,
  keyHint = "",
  depth = 0
): unknown {
  if (depth > 8) return "test_value";

  const def: any = schema._def;
  const typeName: string = def?.typeName;

  switch (typeName) {
    case "ZodOptional":
    case "ZodNullable":
    case "ZodReadonly":
    case "ZodBranded":
    case "ZodCatch":
      return generateValidValue(def.innerType ?? def.type, keyHint, depth + 1);

    case "ZodDefault":
      return def.defaultValue();

    case "ZodEffects":
      return generateValidValue(def.schema, keyHint, depth + 1);

    case "ZodPipeline":
      return generateValidValue(def.in, keyHint, depth + 1);

    case "ZodString":
      return generateValidString(def, keyHint);

    case "ZodNumber":
      return generateValidNumber(def);

    case "ZodBigInt":
      return BigInt(1);

    case "ZodBoolean":
      return true;

    case "ZodDate":
      return new Date("2026-01-01T00:00:00.000Z");

    case "ZodEnum":
      return def.values[0];

    case "ZodNativeEnum":
      return Object.values(def.values)[0];

    case "ZodLiteral":
      return def.value;

    case "ZodNull":
      return null;

    case "ZodUndefined":
      return undefined;

    case "ZodAny":
    case "ZodUnknown":
      return "test_value";

    case "ZodArray": {
      const exactLen = def.exactLength?.value;
      const minLen = def.minLength?.value;
      const maxLen = def.maxLength?.value;
      let len = exactLen ?? Math.max(1, minLen ?? 1);
      if (typeof maxLen === "number") {
        len = Math.min(len, maxLen);
      }
      const items: unknown[] = [];
      for (let i = 0; i < len; i++) {
        items.push(generateValidValue(def.type, keyHint, depth + 1));
      }
      return items;
    }

    case "ZodTuple":
      return (def.items as z.ZodTypeAny[]).map((item) =>
        generateValidValue(item, keyHint, depth + 1)
      );

    case "ZodObject": {
      const shape: Record<string, z.ZodTypeAny> =
        typeof def.shape === "function" ? def.shape() : def.shape;
      const result: Record<string, unknown> = {};
      let populated = 0;

      for (const [k, fieldSchema] of Object.entries(shape)) {
        if (!isOptionalOrDefault(fieldSchema)) {
          result[k] = generateValidValue(fieldSchema, k, depth + 1);
          populated++;
        }
      }

      // Provide concrete identifiers for common all-optional ref objects (compRef, layerRef)
      if (populated === 0) {
        if ("layerIndex" in shape) {
          result.layerIndex = 1;
        } else if ("compId" in shape) {
          result.compId = 1;
        }
      }

      return result;
    }

    case "ZodRecord": {
      const valueSchema = def.valueType ?? z.string();
      return {
        key: generateValidValue(valueSchema, keyHint, depth + 1)
      };
    }

    case "ZodUnion":
    case "ZodDiscriminatedUnion": {
      const options: z.ZodTypeAny[] = Array.isArray(def.options)
        ? def.options
        : Array.from(def.optionsMap?.values?.() ?? []);
      for (const opt of options) {
        const candidate = generateValidValue(opt, keyHint, depth + 1);
        if (schema.safeParse(candidate).success) {
          return candidate;
        }
      }
      return options.length > 0
        ? generateValidValue(options[0], keyHint, depth + 1)
        : "test_value";
    }

    case "ZodIntersection": {
      const left = generateValidValue(def.left, keyHint, depth + 1);
      const right = generateValidValue(def.right, keyHint, depth + 1);
      if (
        typeof left === "object" &&
        left !== null &&
        typeof right === "object" &&
        right !== null
      ) {
        return { ...(left as Record<string, unknown>), ...(right as Record<string, unknown>) };
      }
      return left;
    }

    default:
      return "test_value";
  }
}

/**
 * Generates a minimal valid input object for a registered tool's Zod schema shape.
 */
export function generateValidToolInput(record: RegisteredToolRecord): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const [key, fieldSchema] of Object.entries(record.schemaShape)) {
    if (!isOptionalOrDefault(fieldSchema)) {
      input[key] = generateValidValue(fieldSchema, key, 0);
    }
  }
  return input;
}

/**
 * Finds a deliberately malformed / wrong-type value that fails validation for a given Zod field.
 * Returns { canReject: false } only when the field genuinely accepts arbitrary values (e.g. z.any()).
 */
export function generateMalformedFieldValue(
  fieldSchema: z.ZodTypeAny
): { canReject: boolean; badValue: unknown } {
  const base = unwrapSchema(fieldSchema);
  const typeName = (base._def as any)?.typeName;

  if (typeName === "ZodAny" || typeName === "ZodUnknown") {
    return { canReject: false, badValue: undefined };
  }

  // Test concrete wrong-type / invalid-value candidates against the full fieldSchema
  const candidates: unknown[] = [
    "___INVALID_SENTINEL_ENUM_VALUE___",
    123456789,
    false,
    null,
    { __malformed_sentinel_object__: true },
    ["__malformed_sentinel_array__"],
    -999999999
  ];

  // Put the most direct type mismatch first for clarity
  if (typeName === "ZodString") {
    candidates.unshift(123456789);
  } else if (typeName === "ZodNumber") {
    candidates.unshift("not-a-number");
  } else if (typeName === "ZodBoolean") {
    candidates.unshift("not-a-boolean");
  } else if (typeName === "ZodEnum" || typeName === "ZodNativeEnum") {
    candidates.unshift("__INVALID_ENUM_VALUE__");
  } else if (typeName === "ZodArray" || typeName === "ZodTuple") {
    candidates.unshift("not-an-array");
  } else if (typeName === "ZodObject" || typeName === "ZodRecord") {
    candidates.unshift("not-an-object");
  }

  for (const bad of candidates) {
    if (!fieldSchema.safeParse(bad).success) {
      return { canReject: true, badValue: bad };
    }
  }

  return { canReject: false, badValue: undefined };
}
