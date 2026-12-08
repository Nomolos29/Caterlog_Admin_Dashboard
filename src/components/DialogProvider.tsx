"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertTriangle, ShieldAlert, Info, X } from "lucide-react";

type DialogTone = "default" | "warning" | "danger";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

export interface PromptOptions {
  title: string;
  description?: string;
  inputLabel?: string;
  placeholder?: string;
  defaultValue?: string;
  inputType?: "text" | "number" | "textarea";
  required?: boolean;
  minLength?: number;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog must be used inside DialogProvider");
  }
  return ctx;
}

type ActiveDialog =
  | {
      kind: "confirm";
      options: ConfirmOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: "prompt";
      options: PromptOptions;
      resolve: (value: string | null) => void;
    };

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<ActiveDialog | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setError(null);
      setActive({ kind: "confirm", options, resolve });
    });
  }, []);

  const prompt = useCallback((options: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      setInputValue(options.defaultValue ?? "");
      setError(null);
      setActive({ kind: "prompt", options, resolve });
    });
  }, []);

  const handleClose = useCallback(() => {
    if (!active) return;
    const current = active;
    setActive(null);
    setError(null);
    if (current.kind === "confirm") current.resolve(false);
    else current.resolve(null);
  }, [active]);

  const handleConfirm = useCallback(() => {
    if (!active) return;
    if (active.kind === "confirm") {
      const current = active;
      setActive(null);
      current.resolve(true);
      return;
    }

    const trimmed = inputValue.trim();
    const { required, minLength, inputType } = active.options;
    if (required && !trimmed) {
      setError("This field is required.");
      return;
    }
    if (minLength && trimmed.length < minLength) {
      setError(`Please enter at least ${minLength} characters.`);
      return;
    }
    if (inputType === "number" && (trimmed === "" || Number.isNaN(Number(trimmed)))) {
      setError("Please enter a valid number.");
      return;
    }

    const current = active;
    setActive(null);
    setError(null);
    current.resolve(trimmed);
  }, [active, inputValue]);

  useEffect(() => {
    if (!active) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, handleClose]);

  const tone: DialogTone = active?.options.tone ?? "default";

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}

      {active && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={handleClose}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                    tone === "danger"
                      ? "bg-rose-100 text-rose-600"
                      : tone === "warning"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-indigo-100 text-indigo-600"
                  }`}
                >
                  {tone === "danger" ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : tone === "warning" ? (
                    <AlertTriangle className="h-5 w-5" />
                  ) : (
                    <Info className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {active.options.title}
                  </h3>
                  {active.options.description && (
                    <p className="text-xs text-slate-500 mt-1 whitespace-pre-line leading-relaxed">
                      {active.options.description}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Prompt Input Body */}
            {active.kind === "prompt" && (
              <div className="px-5 pb-2 space-y-1.5">
                {active.options.inputLabel && (
                  <label className="block text-[11px] font-bold text-slate-700">
                    {active.options.inputLabel}
                  </label>
                )}
                {active.options.inputType === "textarea" ? (
                  <textarea
                    autoFocus
                    rows={3}
                    value={inputValue}
                    onChange={(e) => {
                      setInputValue(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={active.options.placeholder}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 px-3 py-2 text-xs text-slate-900 outline-none transition"
                  />
                ) : (
                  <input
                    autoFocus
                    type={active.options.inputType === "number" ? "number" : "text"}
                    value={inputValue}
                    onChange={(e) => {
                      setInputValue(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirm();
                      }
                    }}
                    placeholder={active.options.placeholder}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 px-3 py-2 text-xs text-slate-900 outline-none transition"
                  />
                )}
                {error && (
                  <div className="text-[11px] font-semibold text-rose-600">{error}</div>
                )}
              </div>
            )}

            {/* Footer Actions */}
            <div className="px-5 py-4 mt-2 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                {active.options.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white transition cursor-pointer shadow-xs ${
                  tone === "danger"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : tone === "warning"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                {active.options.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}
