/**
 * Custom rules screen (consciously-custom-rules-vb-collapse).
 */

import { Pencil, Trash2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  SettingsCard,
  SettingsSectionHeader,
} from "@/components/settings/settings-primitives";
import {
  addCustomRule,
  deleteCustomRule,
  loadCustomRulesStore,
  subscribeCustomRules,
  updateCustomRule,
  type CustomRule,
} from "@/lib/custom-rules";

function useCustomRules() {
  return useSyncExternalStore(
    subscribeCustomRules,
    loadCustomRulesStore,
    loadCustomRulesStore,
  );
}

export function CustomRulesSection() {
  const store = useCustomRules();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  function commitAdd() {
    const t = draft.trim();
    if (!t) return;
    addCustomRule(t);
    setDraft("");
  }

  function startEdit(rule: CustomRule) {
    setEditingId(rule.id);
    setEditText(rule.text);
  }

  function commitEdit() {
    if (!editingId) return;
    updateCustomRule(editingId, editText);
    setEditingId(null);
    setEditText("");
  }

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        id="settings-custom-rules"
        title="Custom rules"
        lead="Every meditation follows these."
      />

      <SettingsCard>
        {store.rules.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted sm:px-5">
            No rules yet. Add one below — physical limits, things to avoid, or
            anything every meditation should honour.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {store.rules.map((rule) => (
              <li
                key={rule.id}
                className="flex items-start gap-3 px-4 py-3.5 sm:px-5"
              >
                {editingId === rule.id ? (
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={2}
                      className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[15px] text-foreground outline-none ring-accent/30 focus:ring-2"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          commitEdit();
                        }
                        if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                      onBlur={() => commitEdit()}
                    />
                  </div>
                ) : (
                  <p className="min-w-0 flex-1 text-[15px] leading-snug text-foreground">
                    {rule.text}
                  </p>
                )}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Edit rule"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-accent-soft/40 hover:text-foreground"
                    onClick={() =>
                      editingId === rule.id
                        ? commitEdit()
                        : startEdit(rule)
                    }
                  >
                    <Pencil className="size-3.5" strokeWidth={2} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete rule"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-danger/5 hover:text-danger"
                    onClick={() => deleteCustomRule(rule.id)}
                  >
                    <Trash2 className="size-3.5" strokeWidth={2} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>

      <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-sm sm:px-5">
        <label className="block text-[13px] font-semibold text-foreground">
          Add a rule
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. No breath-holding. I have asthma."
            className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] text-foreground outline-none ring-accent/30 placeholder:text-muted focus:ring-2"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitAdd();
              }
            }}
            onBlur={() => commitAdd()}
          />
        </label>
      </div>
    </div>
  );
}

/** Prefetch / hydrate on mount when linked from Create. */
export function CustomRulesHydrate() {
  useEffect(() => {
    loadCustomRulesStore();
  }, []);
  return null;
}
