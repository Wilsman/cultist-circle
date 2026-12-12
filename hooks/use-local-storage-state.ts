"use client";

import { useState, useEffect, useCallback } from "react";

/** Sent on window when a saved value changes; `detail` is its key. */
const STORED_VALUE_EVENT = "cc:stored-value";

/** Saves a value and tells whatever else on the page shows it. */
export function setStoredValue(key: string, next: string) {
    if (localStorage.getItem(key) === next) return;
    localStorage.setItem(key, next);
    window.dispatchEvent(new CustomEvent(STORED_VALUE_EVENT, { detail: key }));
}

/** Runs `read` whenever the value saved under `key` changes on this page. */
export function onStoredValueChange(key: string, read: () => void) {
    const listener = (event: Event) => {
        if ((event as CustomEvent<string>).detail === key) read();
    };
    window.addEventListener(STORED_VALUE_EVENT, listener);
    return () => window.removeEventListener(STORED_VALUE_EVENT, listener);
}

/**
 * Generic hook for localStorage-backed state with SSR safety.
 * Replaces repetitive useState + useEffect patterns throughout the app.
 *
 * @param key - localStorage key
 * @param defaultValue - default value if nothing saved
 * @param options - optional serialization/validation options
 */
export function useLocalStorageState<T>(
    key: string,
    defaultValue: T,
    options?: {
        serialize?: (value: T) => string;
        deserialize?: (stored: string) => T;
        validate?: (value: unknown) => value is T;
    }
): [T, (value: T | ((prev: T) => T)) => void] {
    const serialize = options?.serialize ?? JSON.stringify;
    const deserialize = options?.deserialize ?? JSON.parse;
    const validate = options?.validate;

    // Initialize from localStorage (SSR-safe)
    const [value, setValue] = useState<T>(() => {
        if (typeof window === "undefined") return defaultValue;
        try {
            const stored = localStorage.getItem(key);
            if (stored === null) return defaultValue;
            const parsed = deserialize(stored);
            if (validate && !validate(parsed)) return defaultValue;
            return parsed as T;
        } catch (e) {
            console.error(`Error reading localStorage key "${key}":`, e);
            return defaultValue;
        }
    });

    // Sync to localStorage when value changes
    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            setStoredValue(key, serialize(value));
        } catch (e) {
            console.error(`Error saving to localStorage key "${key}":`, e);
        }
    }, [key, value, serialize]);

    // Pick up changes made elsewhere on the page, e.g. in the settings
    useEffect(() => {
        return onStoredValueChange(key, () => {
            const stored = localStorage.getItem(key);
            if (stored === null) return;
            setValue((prev) => {
                try {
                    if (serialize(prev) === stored) return prev;
                    const parsed = deserialize(stored);
                    return validate && !validate(parsed) ? prev : parsed;
                } catch {
                    return prev;
                }
            });
        });
    }, [key, serialize, deserialize, validate]);

    // Wrapped setter that handles function updates
    const updateValue = useCallback(
        (newValue: T | ((prev: T) => T)) => {
            setValue((prev) => {
                const resolved =
                    typeof newValue === "function"
                        ? (newValue as (prev: T) => T)(prev)
                        : newValue;
                return resolved;
            });
        },
        []
    );

    return [value, updateValue];
}

/**
 * Simplified version for boolean values
 */
export function useLocalStorageBool(
    key: string,
    defaultValue: boolean
): [boolean, (value: boolean) => void] {
    return useLocalStorageState(key, defaultValue, {
        serialize: (v) => String(v),
        deserialize: (s) => s === "true",
    });
}

/**
 * Simplified version for number values
 */
export function useLocalStorageNumber(
    key: string,
    defaultValue: number,
    options?: { min?: number; max?: number }
): [number, (value: number) => void] {
    return useLocalStorageState(key, defaultValue, {
        serialize: (v) => String(v),
        deserialize: (s) => {
            const parsed = Number(s);
            if (!Number.isFinite(parsed)) return defaultValue;
            if (options?.min !== undefined && parsed < options.min) return defaultValue;
            if (options?.max !== undefined && parsed > options.max) return defaultValue;
            return parsed;
        },
    });
}

/**
 * Simplified version for string values with validation
 */
export function useLocalStorageString<T extends string>(
    key: string,
    defaultValue: T,
    allowedValues?: readonly T[]
): [T, (value: T) => void] {
    return useLocalStorageState(key, defaultValue, {
        serialize: (v) => v,
        deserialize: (s) => {
            if (allowedValues && !allowedValues.includes(s as T)) {
                return defaultValue;
            }
            return s as T;
        },
    });
}
