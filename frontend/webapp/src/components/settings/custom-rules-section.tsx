/**
 * Custom rules screen (consciously-custom-rules-vb-collapse).
 * Per-rule Always add / Create attach checkboxes
 * (consciously-custom-rules-always-add).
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
  setCustomRuleAlwaysAdd,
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

const CHECKBOX_CLASS =
  "size-4 shrink-0 cursor-pointer accent-[var(--accent,#C8A46A)]";

export function CustomRulesSection({
  embedded = false,
  selectedIds,
  onSelectedIdsChange,
}: {
  /** Create flow panel — skip Settings page chrome. */
  embedded?: boolean;
  /** Create: rule ids attached / drafting for this meditation. */
  selectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
} = {}) {
  const store = useCustomRules();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const createSelect =
    embedded && typeof onSelectedIdsChange === "function";
  const selected = new Set(selectedIds ?? []);

  function commitAdd() {
    const t = draft.trim();
    if (!t) return;
    // Create: ticked for this meditation, Always add off.
    // Settings: Always add off (new rules start unticked).
    const next = addCustomRule(t, { alwaysAdd: false });
    setDraft("");
    if (createSelect) {
      const added = next.rules[next.rules.length - 1];
      if (added && !selected.has(added.id)) {
        onSelectedIdsChange!([...(selectedIds ?? []), added.id]);
      }
    }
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

  function toggleSelected(id: string) {
    if (!createSelect) return;
    const cur = selectedIds ?? [];
    if (selected.has(id)) {
      onSelectedIdsChange!(cur.filter((x) => x !== id));
    } else {
      onSelectedIdsChange!([...cur, id]);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {embedded ? null : (
        <SettingsSectionHeader
          id="settings-custom-rules"
          title="Custom rules"
          lead="Every meditation follows these."
        />
      )}

      {createSelect ? (
        <p className="text-sm text-muted">
          Rules set to Always add are ticked for you. Change that in Settings.
        </p>
      ) : null}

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
                {createSelect ? (
                  <input
                    type="checkbox"
                    className={`${CHECKBOX_CLASS} mt-1`}
                    checked={selected.has(rule.id)}
                    onChange={() => toggleSelected(rule.id)}
                    aria-label={`Include “${rule.text}” in this meditation`}
                  />
                ) : null}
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
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-snug text-foreground">
                      {rule.text}
                    </p>
                    {!createSelect ? (
                      <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-sm text-muted">
                        <input
                          type="checkbox"
                          className={CHECKBOX_CLASS}
                          checked={rule.alwaysAdd}
                          onChange={(e) =>
                            setCustomRuleAlwaysAdd(rule.id, e.target.checked)
                          }
                        />
                        Always add
                      </label>
                    ) : null}
                  </div>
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
                    onClick={() => {
                      deleteCustomRule(rule.id);
                      if (createSelect && selected.has(rule.id)) {
                        onSelectedIdsChange!(
                          (selectedIds ?? []).filter((x) => x !== rule.id),
                        );
                      }
                    }}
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
