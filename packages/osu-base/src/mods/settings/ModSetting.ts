import { ModSettingValueChangedListener } from "./ModSettingValueChangedListener";
import { ModSettingValidationIssue } from "./ModSettingValidationIssue";

/**
 * Represents a `Mod` specific setting.
 */
export class ModSetting<T = unknown> {
    /**
     * The legible name of this `ModSetting`.
     */
    readonly name: string;

    /**
     * The description of this `ModSetting`.
     */
    readonly description: string;

    /**
     * The key used to load and save this `ModSetting` from a serialized settings object.
     *
     * If `null`, this `ModSetting` will not be loaded or saved automatically.
     */
    readonly key: string | null;

    /**
     * The formatter to display the value of this `ModSetting`.
     */
    // oxlint-disable-next-line typescript/restrict-template-expressions
    protected readonly displayFormatter: (value: T) => string = (v) => `${v}`;

    private _defaultValue: T;

    /**
     * The default value of this `ModSetting`.
     */
    get defaultValue(): T {
        return this._defaultValue;
    }

    set defaultValue(value: T) {
        this._defaultValue = value;
    }

    private _value: T;

    /**
     * The value of this `ModSetting`.
     */
    get value(): T {
        return this._value;
    }

    set value(value: T) {
        if (this._value !== value) {
            const oldValue = this._value;
            this._value = value;

            for (const listener of this.valueChangedListeners) {
                listener({ oldValue, newValue: value });
            }
        }
    }

    private valueChangedListeners = new Set<
        ModSettingValueChangedListener<T>
    >();

    /**
     * Whether this `ModSetting` is set to its default value.
     */
    get isDefault(): boolean {
        return this._value === this.defaultValue;
    }

    constructor(
        name: string,
        key: string | null,
        description: string,
        defaultValue: T,
    ) {
        this.name = name;
        this.key = key;
        this.description = description;
        this._defaultValue = defaultValue;
        this._value = defaultValue;
    }

    /**
     * Loads the value of this `ModSetting` from a serialized settings object.
     *
     * @param settings The settings object to load from.
     */
    load(settings: Record<string, unknown>): void {
        if (this.key === null) {
            return;
        }

        const stored = settings[this.key];

        if (stored !== undefined && stored !== null) {
            this.value = stored as T;
        }
    }

    /**
     * Validates this `ModSetting`'s entry in a serialized settings object.
     *
     * Note that a missing key is valid (the default value will be used).
     *
     * @param settings The serialized settings object to validate.
     * @yields A message for each issue found.
     */
    // oxlint-disable-next-line require-yield
    *validate(
        settings: Readonly<Record<string, unknown>>,
    ): Generator<ModSettingValidationIssue, void, undefined> {
        // Nothing to validate by default. `void` marks the parameter as used,
        // since subclasses need it.
        // oxlint-disable-next-line typescript/no-meaningless-void-operator
        void settings;
    }

    /**
     * Obtains this `ModSetting`'s entry from a serialized settings object.
     *
     * @param settings The serialized settings object.
     * @returns The serialized value, or `undefined` if this `ModSetting` has no key or the key is absent.
     */
    protected getSerializedValue(
        settings: Readonly<Record<string, unknown>>,
    ): unknown {
        return this.key === null ? undefined : settings[this.key];
    }

    /**
     * Saves the value of this `ModSetting` to a serialized settings object.
     *
     * @param settings The settings object to save to.
     */
    save(settings: Record<string, unknown>): void {
        if (this.key !== null) {
            settings[this.key] = this.value;
        }
    }

    /**
     * Returns a string representation of this `ModSetting`'s value.
     *
     * @returns A string representation of this `ModSetting`'s value.
     */
    toDisplayString(): string {
        return this.formatValue(this.value);
    }

    /**
     * Formats a value of this `ModSetting` to a string using the display formatter.
     *
     * @param value The value to format.
     * @returns The formatted string representation of the value.
     */
    formatValue(value: T): string {
        return this.displayFormatter(value);
    }

    /**
     * Binds an action that will be called when the value of this `ModSetting` changes.
     *
     * @param listener The action to call when the value of this `ModSetting` changes.
     * @param runOnceImmediately Whether to call the action immediately with the current value of this `ModSetting`.
     */
    bindValueChanged(
        listener: ModSettingValueChangedListener<T>,
        runOnceImmediately = false,
    ) {
        this.valueChangedListeners.add(listener);

        if (runOnceImmediately) {
            listener({ oldValue: this.value, newValue: this.value });
        }
    }

    /**
     * Unbinds an action that was previously bound to this `ModSetting`.
     *
     * @param listener The action to unbind.
     */
    unbindValueChanged(listener: ModSettingValueChangedListener<T>) {
        this.valueChangedListeners.delete(listener);
    }
}
