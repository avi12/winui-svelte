import { iteratorHelper } from "./iterator-helper.ts";
import { abandonAll, closeAll, DONE, iteratorOf, iteratorOrSelf } from "./iterator-record.ts";
import type { IteratorRecord } from "./iterator-record.ts";
import type { BuiltIn, Invocation } from "#src/ecmascript/built-in.js";
import { isObject, optionsOf, wordOption } from "#src/ecmascript/values.js";
import type { AnyObject } from "#src/ecmascript/values.js";

const ZipMode = {
  SHORTEST: "shortest",
  LONGEST: "longest",
  STRICT: "strict"
} as const;
type ZipMode = typeof ZipMode[keyof typeof ZipMode];

/** What is walked together, and what one step of it gives. */
interface ZipInput {
  readonly iterators: readonly IteratorRecord[];
  readonly mode: ZipMode;
  /** What stands for the values of an iterator that has ended, in the mode `longest`. */
  readonly padding: readonly unknown[];
  readonly finish: (values: readonly unknown[]) => object;
}

function requestOf([iterables, written]: readonly unknown[]) {
  if (!isObject(iterables)) {
    throw new TypeError("the iterables must be an object");
  }

  const options = optionsOf(written);
  const mode = wordOption({
    options,
    key: "mode",
    words: [ZipMode.SHORTEST, ZipMode.LONGEST, ZipMode.STRICT]
  });
  const padding = mode === ZipMode.LONGEST ? options["padding"] : undefined;
  if (padding === undefined) {
    return {
      iterables,
      mode,
      padding
    };
  }

  if (!isObject(padding)) {
    throw new TypeError("padding must be an object");
  }

  return {
    iterables,
    mode,
    padding
  };
}

// Runs what may throw while iterators are open: they are closed, the last first, and the error stands
function whileOpen<TResult>({ iterators, run }: {
  readonly iterators: readonly IteratorRecord[];
  readonly run: () => TResult;
}) {
  try {
    return run();
  } catch (error) {
    abandonAll(iterators);
    throw error;
  }
}

function iteratorsIn(iterables: AnyObject) {
  const inputs = iteratorOf(iterables);
  const iterators: IteratorRecord[] = [];
  // One that throws by itself is done, so closing it again does nothing
  let next = inputs.step();
  while (next !== DONE) {
    const value = next;
    iterators.push(
      whileOpen({
        iterators: [inputs, ...iterators],
        run: () => iteratorOrSelf(value)
      })
    );
    next = whileOpen({
      iterators: [inputs, ...iterators],
      run: () => inputs.step()
    });
  }

  return iterators;
}

function paddingFrom({ padding, iterators }: {
  readonly padding: AnyObject | undefined;
  readonly iterators: readonly IteratorRecord[];
}) {
  if (padding === undefined) {
    return [];
  }

  return whileOpen({
    iterators,
    run() {
      const values: unknown[] = [];
      const source = iteratorOf(padding);
      while (values.length < iterators.length) {
        const value = source.step();
        if (value === DONE) {
          return values;
        }

        values.push(value);
      }

      source.close();
      return values;
    }
  });
}

class Zip {
  private readonly input: ZipInput;
  private readonly open: Set<IteratorRecord>;

  constructor(input: ZipInput) {
    this.input = input;
    this.open = new Set(input.iterators);
  }

  close() {
    closeAll([...this.open]);
  }

  step() {
    const { iterators, finish } = this.input;
    if (iterators.length === 0) {
      return DONE;
    }

    const values: unknown[] = [];
    for (const [i, iterator] of iterators.entries()) {
      const value = this.valueOf({
        iterator,
        i
      });
      if (value === DONE) {
        return DONE;
      }

      values.push(value);
    }

    return finish(values);
  }

  // A step that throws closes every other iterator
  private stepOf(iterator: IteratorRecord) {
    try {
      const value = iterator.step();
      if (value === DONE) {
        this.open.delete(iterator);
      }

      return value;
    } catch (error) {
      this.open.delete(iterator);
      abandonAll([...this.open]);
      throw error;
    }
  }

  private valueOf({ iterator, i }: {
    readonly iterator: IteratorRecord;
    readonly i: number;
  }) {
    const { mode, padding } = this.input;
    const hasEnded = !this.open.has(iterator);
    const value = hasEnded ? DONE : this.stepOf(iterator);
    if (value !== DONE) {
      return value;
    }

    if (mode === ZipMode.LONGEST) {
      return this.open.size === 0 ? DONE : padding[i];
    }

    if (mode === ZipMode.STRICT) {
      this.assertAllEnded(i);
      return DONE;
    }

    this.close();
    return DONE;
  }

  // In the mode `strict` the first iterator ends the walk, and every other one must end with it
  private assertAllEnded(iEnded: number) {
    const isFirst = iEnded === 0;
    const others = isFirst ? this.input.iterators.slice(1) : [];
    const isLonger = others.some(iterator => this.stepOf(iterator) !== DONE);
    const isUneven = !isFirst || isLonger;
    if (isUneven) {
      abandonAll([...this.open]);
      throw new TypeError("the iterators of a strict zip have different lengths");
    }
  }
}

function zipped(input: ZipInput) {
  const zip = new Zip(input);
  return iteratorHelper({
    step: () => zip.step(),
    close: () => zip.close()
  });
}

function zip({ parameters }: Invocation) {
  const { iterables, mode, padding } = requestOf(parameters);
  const iterators = iteratorsIn(iterables);
  return zipped({
    iterators,
    mode,
    padding: paddingFrom({
      padding,
      iterators
    }),
    finish: values => [...values]
  });
}

function keyedIteratorsIn(iterables: AnyObject) {
  const keys: PropertyKey[] = [];
  const iterators: IteratorRecord[] = [];
  const listed: readonly PropertyKey[] = [...Object.getOwnPropertyNames(iterables), ...Object.getOwnPropertySymbols(iterables)];
  for (const key of listed) {
    whileOpen({
      iterators,
      run() {
        const isListed = Object.getOwnPropertyDescriptor(iterables, key)?.enumerable === true;
        const value = isListed ? iterables[key] : undefined;
        if (value !== undefined) {
          iterators.push(iteratorOrSelf(value));
          keys.push(key);
        }
      }
    });
  }

  return {
    keys,
    iterators
  };
}

function zipKeyed({ parameters }: Invocation) {
  const { iterables, mode, padding } = requestOf(parameters);
  const { keys, iterators } = keyedIteratorsIn(iterables);
  return zipped({
    iterators,
    mode,
    padding: padding === undefined ? [] : whileOpen({
      iterators,
      run: () => keys.map(key => padding[key])
    }),
    finish(values) {
      const result: Record<PropertyKey, unknown> = Object.create(null);
      for (const [i, key] of keys.entries()) {
        result[key] = values[i];
      }

      return result;
    }
  });
}

/** `Iterator.zip` and `Iterator.zipKeyed`. */
export function zipBuiltIns() {
  const owner = "Iterator";
  return [
    {
      owner,
      target: Iterator,
      name: "zip",
      length: 1,
      call: zip
    }, {
      owner,
      target: Iterator,
      name: "zipKeyed",
      length: 1,
      call: zipKeyed
    }
  ] satisfies BuiltIn[];
}
