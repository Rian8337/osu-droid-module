/**
 * Returns the result of `factory`, while telling bundlers that the call has no side effects.
 *
 * Bundlers keep any module-level code they cannot prove free of side effects, along with everything that code
 * references. That includes static field initializers that call a function or constructor, or that read a property
 * (which may run a getter). A class with such a field stays in an app's bundle even when the app never uses the class.
 *
 * Wrapping the initializer in this function lets bundlers drop the field, and its class, when nothing uses them:
 *
 * ```ts
 * class Playfield {
 *     static readonly baseSize = pure(() => new Vector2(512, 384));
 *     static readonly center = pure(() => this.baseSize.scale(0.5));
 * }
 * ```
 *
 * This works because the declaration below is marked `@__NO_SIDE_EFFECTS__`, which Rolldown, Rollup, and esbuild
 * read as "every call to this function can be removed if its result is unused". The mark is a promise that nobody
 * checks: only wrap code whose sole effect is producing its value. A bundler removes the call when the result is
 * unused, so side effects inside `factory`, such as registering something globally, would silently not happen.
 *
 * Bundlers reliably apply the mark to calls in the same module as this declaration, and osu-base's build adds
 * `@__PURE__` to each of those calls, which every bundler understands. Calls from other modules are less reliable:
 * Rolldown skips them when the calling module is part of an import cycle, and other bundlers may not look across
 * modules at all. In another package, put a `@__PURE__` block comment directly before the `pure(...)` call, so that
 * the call carries the mark itself.
 *
 * @param factory A function that computes the value without side effects. It is called once, immediately.
 * @returns The value returned by `factory`.
 */
/* @__NO_SIDE_EFFECTS__ */
export function pure<T>(factory: () => T): T {
    return factory();
}
