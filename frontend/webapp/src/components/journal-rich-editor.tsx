import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import {
  MarkdownClipboard,
  TIPTAP_DISABLE_PLAIN_CLIPBOARD,
} from "@/lib/tiptap-markdown-clipboard";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Image as ImageIcon, List, ListOrdered, Redo2, Undo2, X } from "lucide-react";
import { JournalMobileWritingBar } from "@/components/journal-mobile-writing-bar";
import { JournalVoiceAllowanceBar } from "@/components/journal-voice-allowance-bar";
import {
  APP_MOBILE_TAB_BAR_GAP_PX,
  APP_MOBILE_TAB_BAR_H_PX,
  readMobileTabPillBottomOffsetPx,
} from "@/lib/app-mobile-tab-bar";
import {
  NATIVE_KEYBOARD_EVENT,
  hideSoftwareKeyboard,
  isNativeApp,
  isNativeKeyboardOpen,
  setNativeKeyboardOverlay,
  type NativeKeyboardDetail,
} from "@/lib/native/native-bridge";
import {
  formatJournalEntryCardDate,
  formatJournalEntryDate,
  isoToDateInput,
  dateInputToIso,
} from "@/lib/journal-storage";
import {
  JournalVoiceClip,
  JournalVoiceParagraphAttrs,
  blobToDataUrl,
  clearLiveVoiceDraft,
  dataUrlToBase64,
  formatAudioClock,
  findJournalVoiceClipPosById,
  insertJournalVoiceClipAtCursor,
  NO_SPEECH_LABEL,
  peaksFromAudioBlob,
  plainTextToTipTapHtml,
  replaceTranscriptAfterClip,
  scrubOrphanVoiceHtml,
  stripOrphanJournalVoicePlaceholders,
  updateJournalVoiceClipSrc,
} from "@/components/journal-voice-clip-extension";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
import {
  polishTranscript,
  writeTranscriptionEngineDiag,
} from "@/lib/journal-on-device-speech";
import {
  startVoiceNoteSession,
  type VoiceNoteSession,
} from "@/lib/voice-note";
import { createDictationLevelMeter } from "@/lib/dictation-level";
import {
  transcribeJournalAudio,
  uploadJournalVoice,
} from "@/lib/medimade-api";
import {
  JournalImage,
  compressImageFileToJpegDataUrl,
} from "@/components/journal-image-extension";
import { JournalTranscribeApiContext } from "@/components/journal-transcribe-api-context";
import { JournalPrompt } from "@/components/journal-prompt-extension";
import {
  JournalPromptsPanel,
  type JournalPromptSources,
} from "@/components/journal-prompts-panel";
import { journalPromptMarksFromHtml } from "@/lib/journal-storage";

const editorClass =
  "min-h-[8rem] w-full px-7 py-6 text-base leading-[1.85] text-foreground focus:outline-none " +
  "[&_.ProseMirror]:min-h-[8rem] [&_p]:my-2 [&_p.is-editor-empty:first-child::before]:text-muted/60 " +
  "[&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-medium [&_h2]:tracking-tight " +
  "[&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:font-display [&_h3]:text-base [&_h3]:font-medium " +
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 " +
  "[&_li]:my-0.5 [&_strong]:font-semibold [&_em]:italic " +
  "[&_.journal-prompt-answer_p]:my-0 " +
  "[&_sub]:align-sub [&_sub]:text-[0.75em] [&_sup]:align-super [&_sup]:text-[0.75em] " +
  "[&_img]:my-3 [&_img]:max-h-[28rem] [&_img]:max-w-full [&_img]:rounded-lg";

type Props = {
  entryId: string;
  initialHtml: string;
  initialTitle: string;
  /** Day the entry is about (editable under the title). */
  entryDate: string;
  /** System timestamps for the ⋯ menu info line. */
  createdAt: string;
  updatedAt: string;
  onEntryDateChange?: (iso: string) => void;
  /** When set, shows a mic that records into the journal and enables clip transcription. */
  transcribeApiBase: string | null;
  titlePlaceholder?: string;
  placeholder?: string;
  onHtmlChange: (html: string) => void;
  onTitleChange: (title: string) => void;
  onDelete?: () => void;
  onConnectLifeArea?: () => void;
  connectLifeAreaLabel?: string;
  onGenerateMeditation?: () => void;
  /** Extra classes for the overflow menu (e.g. hide on mobile when chrome is external). */
  entryMenuClassName?: string;
  /** Optional items rendered at the top of the entry overflow menu. */
  entryMenuBefore?: ReactNode;
  /** Mood row above the title (journal entries redesign). */
  headerBefore?: ReactNode;
  /** Connections / meta row below the title. */
  headerAfter?: ReactNode;
  /** Slot under title/meta, above the toolbar (e.g. Reflect meditation card). */
  belowHeader?: ReactNode;
  /** Prompt chips when the body is empty (Reflect). Commented out in the editor. */
  emptyBodyPrompts?: readonly string[];
  /** Life areas, values, and Heal items for the Prompts panel. */
  promptSources?: JournalPromptSources;
  /** Override Prompts pill label (Heal letter: "If you're stuck"). */
  promptsButtonLabel?: string;
  /** Fixed prompt list for the panel (Heal unsent letter). */
  fixedPrompts?: readonly import("@/lib/journal-prompts").JournalPrompt[];
  /** Hide title / date / overflow chrome — body + writing bar only. */
  bodyOnly?: boolean;
  /** Sticky bottom bar (word count + actions). */
  bottomBar?: ReactNode;
  /** Hide the created-date line when date is shown elsewhere. */
  hideCreatedDate?: boolean;
  /**
   * Mobile entry compose (consciously-journal-entry-mobile): one card, floating
   * writing bar, in-page toolbar commented out on phone.
   */
  mobileCardLayout?: boolean;
  /** Passage to highlight when opened from Insights (`?highlight=`). */
  highlightQuote?: string | null;
  /** Opened from a theme page: navy "From your theme …" bar with Back. */
  fromTheme?: { name: string; onBack: () => void } | null;
  /**
   * Extra strip docked above the floating writing bar on phone
   * (e.g. theme context). Prefer writingBarBelow for Create Back/Next.
   */
  writingBarAbove?: ReactNode;
  /**
   * Extra strip under the floating writing bar (formatting above Back/Next).
   */
  writingBarBelow?: ReactNode;
  /** Muted autosave line by the date ("Saving…", "Saved", …). */
  syncStatusLabel?: string | null;
  /**
   * When true, show a tappable "Retry" after the status (failed save).
   * Date truncates; status + Retry + ⋮ stay visible.
   */
  syncStatusCanRetry?: boolean;
  onSyncRetry?: () => void;
  /** Optional secondary footer above the bottom bar (e.g. tags). */
  children?: ReactNode;
  /**
   * Below the body text inside the scroll/paper (all breakpoints).
   * Used for automatic Themes — not hidden on phone like `children`.
   */
  afterBody?: ReactNode;
  /** Fires when title or body loses focus (cloud flush). */
  onContentBlur?: () => void;
};

export function JournalRichEditor({
  entryId,
  initialHtml,
  initialTitle,
  entryDate,
  createdAt,
  updatedAt,
  onEntryDateChange,
  transcribeApiBase,
  titlePlaceholder = "Title",
  placeholder = "Write what's on your mind…",
  onHtmlChange,
  onTitleChange,
  onDelete,
  onConnectLifeArea,
  connectLifeAreaLabel = "Connect to life area",
  onGenerateMeditation,
  entryMenuClassName,
  entryMenuBefore,
  headerBefore,
  headerAfter,
  belowHeader,
  emptyBodyPrompts: _emptyBodyPrompts,
  promptSources,
  promptsButtonLabel = "Prompts",
  fixedPrompts,
  bodyOnly = false,
  bottomBar,
  hideCreatedDate = false,
  mobileCardLayout = false,
  highlightQuote = null,
  fromTheme = null,
  writingBarAbove = null,
  writingBarBelow = null,
  syncStatusLabel = null,
  syncStatusCanRetry = false,
  onSyncRetry,
  children,
  afterBody,
  onContentBlur,
}: Props) {
  const titleSeededForEntryRef = useRef<string | null>(null);
  const editorSeededForEntryRef = useRef<string | null>(null);
  const [entryTitle, setEntryTitle] = useState(initialTitle);
  const [menuOpen, setMenuOpen] = useState(false);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const [toolbarMoreOpen, setToolbarMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voicePaused, setVoicePaused] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [voiceBars, setVoiceBars] = useState<number[]>(() =>
    Array.from({ length: 48 }, () => 0.12),
  );
  const [bodyEmpty, setBodyEmpty] = useState(true);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [usedPromptIds, setUsedPromptIds] = useState<string[]>([]);
  const [bodyFocused, setBodyFocused] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const entryScrollRef = useRef<HTMLDivElement | null>(null);
  const entryCardRef = useRef<HTMLDivElement | null>(null);
  /** True once --journal-entry-app-h is written for this mount (reset only on orientation). */
  const appHeightRecordedRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaRecorderMimeRef = useRef<string>("");
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const voiceDraftPosRef = useRef<number | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceLevelRafRef = useRef<number | null>(null);
  const silenceSecRef = useRef(0);
  const voiceSecondsRef = useRef(0);
  const finishRecordingRef = useRef<() => void>(() => {});
  const [serverFallbackMode, setServerFallbackMode] = useState(false);
  const [silenceNote, setSilenceNote] = useState<string | null>(null);
  const voicePeaksAccRef = useRef<number[]>([]);
  /** v7 VoiceNote single-capture session (native + web). */
  const voiceNoteSessionRef = useRef<VoiceNoteSession | null>(null);
  /** Live partial preview — React overlay only, never TipTap content. */
  const [livePreviewText, setLivePreviewText] = useState<string | null>(null);
  const dictationLevelRef = useRef(
    createDictationLevelMeter({ barCount: 48, pulseAfterMs: 500 }),
  );

  useEffect(() => {
    return dictationLevelRef.current.subscribe((s) => {
      setVoiceLevel(s.level);
      setVoiceBars(s.bars);
    });
  }, []);

  const stopVoiceMetering = useCallback(() => {
    if (voiceTimerRef.current != null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (voiceLevelRafRef.current != null) {
      window.cancelAnimationFrame(voiceLevelRafRef.current);
      voiceLevelRafRef.current = null;
    }
    dictationLevelRef.current.disarm();
  }, []);

  const stopMediaRecorderAndCollectBlob = useCallback(async (): Promise<Blob | null> => {
    stopVoiceMetering();
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== "inactive") {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    const parts = mediaChunksRef.current;
    mediaChunksRef.current = [];
    const preferred =
      mediaRecorderMimeRef.current ||
      (typeof rec?.mimeType === "string" ? rec.mimeType : "") ||
      "audio/webm";
    mediaRecorderMimeRef.current = "";
    if (!parts.length) return null;
    const chunkType = (parts[0] as Blob).type;
    return new Blob(parts, { type: chunkType || preferred });
  }, [stopVoiceMetering]);

  const clearVoiceDraftLeftovers = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    clearLiveVoiceDraft(ed, voiceDraftPosRef);
    stripOrphanJournalVoicePlaceholders(ed);
  }, []);

  /*
   * LEGACY (pre-v7): MediaRecorder + AnalyserNode metering.
   * Commented out — VoiceNote owns the mic (single capture). Keep for rollback.
   *
  const startVoiceMetering = useCallback((stream: MediaStream) => { … }, …);
  const startMediaRecorderPath = useCallback(async () => { … }, …);
   */

  const pushVoiceNoteLevel = useCallback((level: number) => {
    const n = Math.max(0, Math.min(1, level));
    dictationLevelRef.current.push(n);
    voicePeaksAccRef.current.push(n);
    if (voicePeaksAccRef.current.length > 240) {
      voicePeaksAccRef.current = voicePeaksAccRef.current.slice(-240);
    }
    if (n < 0.08) silenceSecRef.current += 1 / 15;
    else silenceSecRef.current = 0;
    if (silenceSecRef.current >= 60) {
      silenceSecRef.current = 0;
      setSilenceNote("Stopped after a minute of silence");
      finishRecordingRef.current();
    }
  }, []);

  const startVoiceRecording = useCallback(async () => {
    setVoiceError(null);
    if (!transcribeApiBase || voiceBusy) return;
    clearVoiceDraftLeftovers();
    setLivePreviewText(null);
    voiceDraftPosRef.current = null;
    voicePeaksAccRef.current = [];
    silenceSecRef.current = 0;
    voiceSecondsRef.current = 0;
    setServerFallbackMode(false);
    setVoicePaused(false);
    setVoiceSeconds(0);
    stopVoiceMetering();

    // v7: one VoiceNote capture feeds file + on-device speech + levels.
    // Waveform uses shared dictation-level meter (VoiceNote `level` events).
    try {
      if (voiceNoteSessionRef.current) {
        await voiceNoteSessionRef.current.cancel();
        voiceNoteSessionRef.current = null;
      }
      dictationLevelRef.current.arm();
      const session = await startVoiceNoteSession({
        onPartial: (text) => {
          setLivePreviewText(text.trim() || null);
        },
        onLevel: pushVoiceNoteLevel,
      });
      voiceNoteSessionRef.current = session;
      voiceTimerRef.current = window.setInterval(() => {
        setVoiceSeconds((s) => {
          const next = s + 1;
          voiceSecondsRef.current = next;
          return next;
        });
      }, 1000);
      setVoiceRecording(true);
      writeTranscriptionEngineDiag(
        "on-device",
        "VoiceNote single-capture (v7)",
      );
    } catch (e) {
      dictationLevelRef.current.disarm();
      const msg = e instanceof Error ? e.message : "Could not access microphone";
      setVoiceError(msg);
    }
  }, [
    clearVoiceDraftLeftovers,
    pushVoiceNoteLevel,
    stopVoiceMetering,
    transcribeApiBase,
    voiceBusy,
  ]);

  // Keep show/hide clips in sync with the account preference.
  useEffect(() => {
    let cancelled = false;
    void import("@/lib/journal-voice-clips-pref").then(async (m) => {
      m.applyShowVoiceClipsToDom(m.readShowVoiceClips());
      try {
        const { fetchUserSettings } = await import("@/lib/settings-api");
        const { settings } = await fetchUserSettings();
        if (!cancelled) m.syncShowVoiceClipsFromSettings(settings);
      } catch {
        /* offline / local */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Journal entry: shrink the web view with the keyboard (native resize) so the
  // page can scroll the caret above the writing bar. Restore overlay on leave.
  useEffect(() => {
    if (!mobileCardLayout || !isNativeApp()) return;
    setNativeKeyboardOverlay(false);
    return () => {
      setNativeKeyboardOverlay(true);
    };
  }, [mobileCardLayout]);

  // Lock card min-height to a one-shot keyboard-closed app height (CSS vars).
  // Never re-read innerHeight / visualViewport on keyboard show/hide — only
  // record again on orientation change.
  useEffect(() => {
    if (!mobileCardLayout) return;

    const root = document.documentElement;
    const APP_H = "--journal-entry-app-h";
    const CARD_INSET = "--journal-entry-card-inset";

    const keyboardOccludes = () => {
      if (isNativeApp() && isNativeKeyboardOpen()) return true;
      const vv = window.visualViewport;
      if (!vv) return false;
      return Math.max(0, window.innerHeight - vv.height - vv.offsetTop) > 80;
    };

    const record = (force = false) => {
      if (!force && appHeightRecordedRef.current) return;
      if (keyboardOccludes()) return;
      const card = entryCardRef.current ?? entryScrollRef.current;
      if (!card) return;
      // Capture while keyboard is closed — do not use these live later.
      const appH = Math.round(window.innerHeight);
      const inset = Math.round(card.getBoundingClientRect().top);
      if (appH <= 0) return;
      root.style.setProperty(APP_H, `${appH}px`);
      root.style.setProperty(CARD_INSET, `${Math.max(0, inset)}px`);
      appHeightRecordedRef.current = true;
    };

    record();
    // Layout can settle a beat after mount; still only while closed + once.
    const t1 = window.setTimeout(() => record(), 50);
    const t2 = window.setTimeout(() => record(), 200);

    // If the keyboard was open on entry, wait until it closes, then record once.
    const onNative = (e: Event) => {
      const detail = (e as CustomEvent<NativeKeyboardDetail>).detail;
      if (!detail.open) record();
    };
    window.addEventListener(NATIVE_KEYBOARD_EVENT, onNative);

    const onOrientation = () => {
      appHeightRecordedRef.current = false;
      // Wait for the rotated layout; keyboard is typically closed after rotate.
      window.setTimeout(() => record(true), 350);
    };
    window.addEventListener("orientationchange", onOrientation);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener(NATIVE_KEYBOARD_EVENT, onNative);
      window.removeEventListener("orientationchange", onOrientation);
      root.style.removeProperty(APP_H);
      root.style.removeProperty(CARD_INSET);
      appHeightRecordedRef.current = false;
    };
  }, [mobileCardLayout]);

  const scrollCaretAboveWritingBar = useCallback(() => {
    const ed = editorRef.current;
    const scroller = entryScrollRef.current;
    if (!ed || !scroller || typeof window === "undefined") return;
    try {
      const coords = ed.view.coordsAtPos(ed.state.selection.head);
      const barBottom = readMobileTabPillBottomOffsetPx();
      const clearAboveBar =
        APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX + 24;
      const limitY = window.innerHeight - barBottom - clearAboveBar;
      if (coords.bottom > limitY) {
        scroller.scrollBy({
          top: coords.bottom - limitY,
          behavior: "smooth",
        });
      } else if (coords.top < 72) {
        scroller.scrollBy({
          top: coords.top - 72,
          behavior: "smooth",
        });
      }
    } catch {
      /* selection can be transiently invalid */
    }
  }, []);

  // Overview “Talk it out” sets this before navigating to a new entry.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("journal-autostart-voice") !== "1") return;
      sessionStorage.removeItem("journal-autostart-voice");
    } catch {
      return;
    }
    const t = window.setTimeout(() => {
      void startVoiceRecording();
    }, 450);
    return () => window.clearTimeout(t);
  }, [startVoiceRecording]);

  const finishRecordingIntoEditor = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed || voiceBusy) return;
    setVoiceError(null);
    setVoiceBusy(true);
    setVoiceRecording(false);
    setVoicePaused(false);
    const note = silenceNote;
    setSilenceNote(null);
    // Preview is never document content — clear overlay + any orphan drafts.
    setLivePreviewText(null);
    clearVoiceDraftLeftovers();
    stopVoiceMetering();

    const session = voiceNoteSessionRef.current;
    voiceNoteSessionRef.current = null;
    try {
      if (!session) {
        setVoiceError("No audio captured.");
        return;
      }
      const stopped = await session.stop();
      if (!stopped.blob || stopped.blob.size < 256) {
        setVoiceError("Recording too short.");
        return;
      }
      const mimeType = (stopped.mimeType || "audio/mp4").split(";")[0] || "audio/mp4";
      const durationSec = Math.max(1, Math.round(stopped.durationMs / 1000));
      const peaks =
        stopped.waveform.length > 0
          ? stopped.waveform
              .slice(0, 60)
              .map((p) => Number(p).toFixed(3))
              .join(",")
          : (await peaksFromAudioBlob(stopped.blob)) || "";

      const polished = polishTranscript(stopped.transcript || "");
      const needsServerFallback =
        !polished && Boolean(stopped.reason); // on-device unavailable, not silence
      const transcriptForInsert = polished
        ? polished
        : needsServerFallback
          ? "Transcribing…"
          : NO_SPEECH_LABEL;

      const { clipId } = insertJournalVoiceClipAtCursor(ed, {
        src: stopped.localUrl,
        mimeType,
        peaks: peaks || null,
        transcriptPlain: transcriptForInsert,
        transcriptHtml: plainTextToTipTapHtml(transcriptForInsert),
      });

      if (note) {
        ed.chain()
          .focus()
          .insertContent(
            `<p data-voice-transcript="1"><em class="journal-voice-live">${note}</em></p>`,
          )
          .run();
      }

      const dataUrl = await blobToDataUrl(stopped.blob);
      void (async () => {
        try {
          const uploaded = await uploadJournalVoice({
            audioBase64: dataUrlToBase64(dataUrl),
            mimeType,
          });
          const edNow = editorRef.current;
          if (edNow) updateJournalVoiceClipSrc(edNow, clipId, uploaded.url);
        } catch (e) {
          console.error("[journal-voice] upload failed", e);
        }
      })();

      if (needsServerFallback) {
        setServerFallbackMode(true);
        writeTranscriptionEngineDiag(
          "server",
          stopped.reason || "VoiceNote on-device unavailable",
        );
        try {
          const { text, deferred, resetsAt } = await transcribeJournalAudio({
            audioBase64: dataUrlToBase64(dataUrl),
            mimeType,
            durationSec,
            feature: "journal-transcribe",
          });
          let replacement: string;
          if (deferred) {
            const when = resetsAt
              ? new Date(resetsAt).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })
              : "next month";
            replacement = `Transcribes on ${when}`;
          } else {
            replacement = polishTranscript(text || "") || NO_SPEECH_LABEL;
          }
          const edNow = editorRef.current ?? ed;
          const clipPos = findJournalVoiceClipPosById(edNow, clipId);
          if (clipPos != null) {
            replaceTranscriptAfterClip(edNow, clipPos, replacement);
          }
        } catch (e) {
          const edNow = editorRef.current ?? ed;
          const clipPos = findJournalVoiceClipPosById(edNow, clipId);
          if (clipPos != null) {
            replaceTranscriptAfterClip(edNow, clipPos, NO_SPEECH_LABEL);
          }
          setVoiceError(
            e instanceof Error ? e.message : "Could not transcribe recording",
          );
        } finally {
          setServerFallbackMode(false);
        }
      } else {
        writeTranscriptionEngineDiag(
          polished ? "on-device" : "none",
          polished
            ? "VoiceNote on-device transcript"
            : "VoiceNote silence / empty transcript",
        );
      }
      clearVoiceDraftLeftovers();
      setLivePreviewText(null);
    } catch (e) {
      console.error("[journal-voice] finish failed", e);
      setVoiceError(e instanceof Error ? e.message : "Could not save recording");
    } finally {
      setVoiceBusy(false);
      setVoiceSeconds(0);
      voiceSecondsRef.current = 0;
      voicePeaksAccRef.current = [];
    }
  }, [clearVoiceDraftLeftovers, silenceNote, stopVoiceMetering, voiceBusy]);

  finishRecordingRef.current = () => {
    void finishRecordingIntoEditor();
  };

  const cancelVoiceRecording = useCallback(async () => {
    setLivePreviewText(null);
    clearVoiceDraftLeftovers();
    setVoiceRecording(false);
    setVoicePaused(false);
    setVoiceSeconds(0);
    voicePeaksAccRef.current = [];
    stopVoiceMetering();
    const session = voiceNoteSessionRef.current;
    voiceNoteSessionRef.current = null;
    if (session) {
      try {
        await session.cancel();
      } catch {
        /* */
      }
    }
    // Legacy MediaRecorder cleanup if anything left behind.
    await stopMediaRecorderAndCollectBlob();
    setVoiceError(null);
  }, [clearVoiceDraftLeftovers, stopMediaRecorderAndCollectBlob, stopVoiceMetering]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Subscript,
      Superscript,
      MarkdownClipboard,
      Placeholder.configure({
        placeholder: ({ editor: ed, pos }) => {
          try {
            const $pos = ed.state.doc.resolve(pos + 1);
            for (let depth = $pos.depth; depth > 0; depth--) {
              if ($pos.node(depth).type.name === "journalPrompt") {
                return "Write your answer…";
              }
            }
          } catch {
            /* position can sit at the end of the doc */
          }
          return placeholder;
        },
        emptyEditorClass: "is-editor-empty",
      }),
      JournalVoiceClip,
      JournalVoiceParagraphAttrs,
      JournalImage,
      JournalPrompt,
    ],
    content: scrubOrphanVoiceHtml(initialHtml),
    immediatelyRender: false,
    enableCoreExtensions: TIPTAP_DISABLE_PLAIN_CLIPBOARD,
    editorProps: {
      attributes: {
        class: editorClass,
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: ed }) => {
      editorRef.current = ed;
      setBodyEmpty(ed.isEmpty);
      setUsedPromptIds(
        journalPromptMarksFromHtml(ed.getHTML())
          .map((mark) => mark.id)
          .filter(Boolean),
      );
      onHtmlChange(ed.getHTML());
    },
    onCreate: ({ editor: ed }) => {
      editorRef.current = ed;
      if (stripOrphanJournalVoicePlaceholders(ed)) {
        onHtmlChange(ed.getHTML());
      }
      setBodyEmpty(ed.isEmpty);
      setUsedPromptIds(
        journalPromptMarksFromHtml(ed.getHTML())
          .map((mark) => mark.id)
          .filter(Boolean),
      );
    },
  });

  useEffect(() => {
    if (titleSeededForEntryRef.current === entryId) return;
    titleSeededForEntryRef.current = entryId;
    setEntryTitle(initialTitle);
  }, [entryId, initialTitle]);

  useEffect(() => {
    if (!editor) return;
    if (editorSeededForEntryRef.current === entryId) return;
    editorSeededForEntryRef.current = entryId;
    editor.commands.setContent(scrubOrphanVoiceHtml(initialHtml), {
      emitUpdate: false,
    });
    stripOrphanJournalVoicePlaceholders(editor);
    setBodyEmpty(editor.isEmpty);
  }, [entryId, initialHtml, editor]);

  useEffect(() => {
    if (!editor) return;
    const timer = window.setTimeout(() => {
      let armed = false;
      try {
        armed = sessionStorage.getItem("journal-focus-prompt") === "1";
      } catch {
        return;
      }
      if (!armed) return;
      let pos: number | null = null;
      editor.state.doc.descendants((node, at) => {
        if (node.type.name === "journalPrompt") {
          pos = at + 2;
          return false;
        }
      });
      if (pos == null) return;
      editor.commands.focus(pos);
      try {
        sessionStorage.removeItem("journal-focus-prompt");
      } catch {
        /* ignore */
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editor, entryId]);

  /** New entries: focus the body so the caret + keyboard are ready (mobile). */
  useEffect(() => {
    if (!editor || !mobileCardLayout) return;
    let armed = false;
    try {
      armed = sessionStorage.getItem("journal-autofocus-body") === "1";
    } catch {
      return;
    }
    if (!armed) return;
    const timer = window.setTimeout(() => {
      editor.commands.focus("end");
      try {
        sessionStorage.removeItem("journal-autofocus-body");
      } catch {
        /* ignore */
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [editor, entryId, mobileCardLayout]);

  useEffect(() => {
    if (!mobileCardLayout || !editor) return;
    const onUpdate = () => {
      if (!keyboardOpen && !isNativeKeyboardOpen()) return;
      scrollCaretAboveWritingBar();
    };
    editor.on("selectionUpdate", onUpdate);
    editor.on("update", onUpdate);
    const onNative = (e: Event) => {
      const detail = (e as CustomEvent<NativeKeyboardDetail>).detail;
      if (detail.open) {
        window.requestAnimationFrame(() => scrollCaretAboveWritingBar());
      }
    };
    window.addEventListener(NATIVE_KEYBOARD_EVENT, onNative);
    const vv = window.visualViewport;
    const onVv = () => {
      if (keyboardOpen || isNativeKeyboardOpen()) scrollCaretAboveWritingBar();
    };
    vv?.addEventListener("resize", onVv);
    return () => {
      editor.off("selectionUpdate", onUpdate);
      editor.off("update", onUpdate);
      window.removeEventListener(NATIVE_KEYBOARD_EVENT, onNative);
      vv?.removeEventListener("resize", onVv);
    };
  }, [editor, keyboardOpen, mobileCardLayout, scrollCaretAboveWritingBar]);

  useEffect(() => {
    if (!editor) return;
    const onFocus = () => setBodyFocused(true);
    const onBlur = () => {
      setBodyFocused(false);
      onContentBlur?.();
    };
    editor.on("focus", onFocus);
    editor.on("blur", onBlur);
    return () => {
      editor.off("focus", onFocus);
      editor.off("blur", onBlur);
    };
  }, [editor, onContentBlur]);

  useEffect(() => {
    if (!editor || !highlightQuote?.trim()) return;
    const root = editor.view.dom as HTMLElement;
    const quote = highlightQuote.trim();
    // Clear prior marks
    root.querySelectorAll("mark[data-insights-highlight]").forEach((el) => {
      const parent = el.parentNode;
      if (!parent) return;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    });

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) {
      if (n.nodeType === Node.TEXT_NODE && n.textContent) nodes.push(n as Text);
    }
    const haystack = nodes.map((t) => t.textContent ?? "").join("");
    const lower = haystack.toLowerCase();
    const idx = lower.indexOf(quote.toLowerCase());
    if (idx < 0) return;

    let remaining = idx;
    let startNode: Text | null = null;
    let startOffset = 0;
    let endNode: Text | null = null;
    let endOffset = 0;
    let cursor = 0;
    for (const t of nodes) {
      const len = t.textContent?.length ?? 0;
      if (!startNode && remaining < len) {
        startNode = t;
        startOffset = remaining;
      }
      if (startNode && cursor + len >= idx + quote.length) {
        endNode = t;
        endOffset = idx + quote.length - cursor;
        break;
      }
      if (!startNode) remaining -= len;
      cursor += len;
    }
    if (!startNode || !endNode) return;
    try {
      const range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, Math.min(endOffset, endNode.textContent?.length ?? 0));
      const mark = document.createElement("mark");
      mark.setAttribute("data-insights-highlight", "1");
      mark.className =
        "rounded-sm bg-accent-soft px-0.5 transition-colors duration-[2.5s]";
      range.surroundContents(mark);
      mark.scrollIntoView({ block: "center", behavior: "smooth" });
      const fade = window.setTimeout(() => {
        mark.classList.add("bg-transparent");
      }, 500);
      const cleanup = window.setTimeout(() => {
        if (!mark.parentNode) return;
        const parent = mark.parentNode;
        while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
        parent.removeChild(mark);
      }, 3500);
      return () => {
        window.clearTimeout(fade);
        window.clearTimeout(cleanup);
      };
    } catch {
      /* surroundContents can fail on partial elements — ignore */
    }
  }, [editor, entryId, highlightQuote, initialHtml]);

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    return () => {
      void cancelVoiceRecording();
    };
  }, [entryId, cancelVoiceRecording]);

  useEffect(() => {
    setMenuOpen(false);
    setToolbarMoreOpen(false);
  }, [entryId]);

  useEffect(() => {
    if (!voiceRecording) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") void cancelVoiceRecording();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [voiceRecording, cancelVoiceRecording]);

  useEffect(() => {
    if (!voiceRecording) return;
    function onVis() {
      const rec = mediaRecorderRef.current;
      if (!rec) return;
      if (document.hidden) {
        setVoicePaused(true);
        try {
          if (rec.state === "recording") rec.pause();
        } catch {
          /* */
        }
      } else {
        setVoicePaused(false);
        try {
          if (rec.state === "paused") rec.resume();
        } catch {
          /* */
        }
      }
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [voiceRecording]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (!editor) {
    return (
      <div className="min-h-[12rem] flex-1 animate-pulse rounded-[6px] bg-surface-2/40" />
    );
  }

  const showEntryMenu = Boolean(
    onDelete || onConnectLifeArea || onGenerateMeditation || entryMenuBefore,
  );
  const menuItemClass =
    "block w-full cursor-pointer px-3 py-2 text-left text-sm text-foreground hover:bg-accent-soft/30";

  const renderSyncStatus = () =>
    syncStatusLabel || syncStatusCanRetry ? (
      <span
        className={`inline-flex shrink-0 items-baseline gap-1 whitespace-nowrap text-[11px] ${
          syncStatusCanRetry ? "text-danger" : "text-muted"
        }`}
      >
        {syncStatusLabel ? <span>{syncStatusLabel}</span> : null}
        {syncStatusCanRetry && onSyncRetry ? (
          <>
            <span aria-hidden>·</span>
            <button
              type="button"
              className="cursor-pointer font-medium underline-offset-2 hover:underline"
              onClick={() => onSyncRetry()}
            >
              Retry
            </button>
          </>
        ) : null}
      </span>
    ) : null;

  const entryDateControl = (
    <span className="inline-flex min-w-0 max-w-full items-baseline gap-2">
      {onEntryDateChange ? (
        <span className="relative inline-flex min-w-0 items-center">
          <button
            type="button"
            className="min-w-0 cursor-pointer truncate whitespace-nowrap text-[12px] text-muted underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => {
              const el = dateInputRef.current;
              if (!el) return;
              try {
                el.showPicker?.();
              } catch {
                el.click();
              }
            }}
          >
            <time dateTime={entryDate}>
              {formatJournalEntryCardDate(entryDate)}
            </time>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={isoToDateInput(entryDate)}
            onChange={(ev) => {
              const iso = dateInputToIso(ev.target.value);
              if (iso) onEntryDateChange(iso);
            }}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            tabIndex={-1}
            aria-label="Entry date"
          />
        </span>
      ) : (
        <time
          dateTime={entryDate}
          className="min-w-0 truncate whitespace-nowrap text-[12px] text-muted"
        >
          {formatJournalEntryCardDate(entryDate)}
        </time>
      )}
      {renderSyncStatus()}
    </span>
  );

  const recordingBarInner = (
    <div className="flex h-full w-full items-center gap-2">
      <button
        type="button"
        aria-label="Cancel recording"
        disabled={voiceBusy}
        onClick={() => void cancelVoiceRecording()}
        className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-50"
      >
        <X aria-hidden className="size-5" strokeWidth={2} />
      </button>
      <span className="flex shrink-0 items-center gap-2">
        <span
          className="relative flex size-2.5 items-center justify-center"
          aria-hidden
        >
          <span className="absolute size-4 rounded-full bg-danger/25" />
          <span className="relative size-2.5 rounded-full bg-danger" />
        </span>
        <span className="min-w-[2.5rem] font-mono text-[13px] tabular-nums text-foreground">
          {voicePaused
            ? "Paused"
            : serverFallbackMode && voiceSeconds >= 13 * 60
              ? `${Math.max(0, 15 * 60 - voiceSeconds)}s left`
              : formatAudioClock(voiceSeconds)}
        </span>
      </span>
      <div
        className="flex h-8 min-w-0 flex-1 items-end justify-between gap-px px-1"
        aria-hidden
      >
        {voiceBars.map((h, i) => (
          <span
            key={i}
            className="w-[2px] rounded-full bg-accent/70"
            style={{
              height: `${Math.max(12, Math.round(h * 100))}%`,
              opacity: 0.35 + voiceLevel * 0.65,
            }}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label="Done recording"
        disabled={voiceBusy}
        onClick={() => void finishRecordingIntoEditor()}
        className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#AFC2DC] text-on-accent disabled:opacity-50"
        style={PRIMARY_ACCENT_FILL_STYLE}
      >
        <Check aria-hidden className="size-4" strokeWidth={2.5} />
      </button>
    </div>
  );

  const micButton = transcribeApiBase ? (
    <button
      type="button"
      title="Record voice"
      aria-label="Record voice"
      disabled={voiceBusy || voiceRecording}
      onClick={() => {
        if (voiceBusy || voiceRecording) return;
        void startVoiceRecording();
      }}
      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill-gradient text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <IconMic />
    </button>
  ) : null;

  const fromThemeBar = fromTheme ? (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-full bg-[color:var(--player-surface-start)] px-4 py-2 text-[13px] text-white shadow-sm md:rounded-none md:px-7 md:py-2.5"
    >
      <span className="min-w-0 truncate">
        From your theme{" "}
        <span className="font-semibold">{fromTheme.name}</span>
      </span>
      <button
        type="button"
        onClick={fromTheme.onBack}
        className="shrink-0 cursor-pointer rounded-full border border-white/30 px-3 py-0.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/10"
      >
        Back
      </button>
    </div>
  ) : null;

  const writingBarPortal =
    mobileCardLayout && typeof document !== "undefined" ? (
      <>
        {/* v7: allowance only while actually on server Whisper fallback. */}
        {serverFallbackMode ? (
          <div className="pointer-events-none fixed inset-x-0 z-[119] px-3 md:hidden">
            <div
              className="pointer-events-auto mx-auto max-w-lg rounded-2xl border border-border bg-card/95 px-3 py-2 shadow-sm backdrop-blur-sm"
              style={{
                bottom: "calc(env(safe-area-inset-bottom, 0px) + 72px)",
                position: "fixed",
                left: 12,
                right: 12,
              }}
            >
              <JournalVoiceAllowanceBar forceShow compact />
            </div>
          </div>
        ) : null}
        <JournalMobileWritingBar
          nativeResize
          aboveBar={writingBarAbove ?? fromThemeBar}
          belowBar={writingBarBelow}
          onKeyboardOpenChange={setKeyboardOpen}
        >
          {voiceRecording ? (
            recordingBarInner
          ) : (
            <>
              {micButton}
              <ToolbarBtn
                label="Bold"
                active={editor.isActive("bold")}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <span className="font-bold">B</span>
              </ToolbarBtn>
              <ToolbarBtn
                label="Italic"
                active={editor.isActive("italic")}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <span className="italic">I</span>
              </ToolbarBtn>
              <ToolbarBtn
                label="More formatting"
                active={toolbarMoreOpen}
                onClick={() => setToolbarMoreOpen((v) => !v)}
              >
                <IconDotsHorizontal />
              </ToolbarBtn>
              <button
                type="button"
                onClick={() => setPromptsOpen((open) => !open)}
                aria-pressed={promptsOpen}
                style={PRIMARY_ACCENT_FILL_STYLE}
                className="ml-auto inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full accent-fill-gradient px-3 text-[13px] font-semibold text-on-accent transition-opacity hover:opacity-90"
              >
                {promptsButtonLabel}
              </button>
            </>
          )}
        </JournalMobileWritingBar>
      </>
    ) : null;

  const writingBarStackExtra =
    (writingBarAbove ?? fromThemeBar
      ? APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX
      : 0) +
    (writingBarBelow
      ? APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX
      : 0);
  const writingBarClearancePx =
    APP_MOBILE_TAB_BAR_H_PX +
    APP_MOBILE_TAB_BAR_GAP_PX +
    readMobileTabPillBottomOffsetPx() +
    writingBarStackExtra;

  return (
    <div
      className={`flex min-h-0 flex-1 bg-transparent ${
        mobileCardLayout
          ? "max-sm:overflow-y-auto max-sm:overscroll-contain sm:overflow-hidden"
          : "overflow-hidden"
      }`}
      ref={mobileCardLayout ? entryScrollRef : undefined}
      onMouseDown={(e) => {
        if (!mobileCardLayout) return;
        const t = e.target as HTMLElement;
        // Tap empty page chrome outside the card → dismiss keyboard.
        if (t.closest("[data-journal-entry-card]")) return;
        if (t.closest(".ProseMirror")) return;
        hideSoftwareKeyboard();
      }}
    >
      {/* Fills the writing pane; parent journal shell is max-w-6xl + right pattern gutter.
          Mobile: height follows content (never viewport-tied / never shrinks with keyboard). */}
      <div
        ref={mobileCardLayout ? entryCardRef : undefined}
        data-journal-entry-card="1"
        className={`relative flex min-h-0 w-full min-w-0 flex-col ${
          mobileCardLayout
            ? "journal-entry-paper journal-entry-paper-from-sm max-sm:h-auto max-sm:min-h-[calc(var(--journal-entry-app-h)-var(--journal-entry-card-inset,0px))] max-sm:flex-none max-sm:overflow-visible max-sm:bg-transparent sm:flex-1 sm:overflow-hidden sm:bg-[color:var(--journal-warm-bg)]"
            : "flex-1 journal-entry-paper overflow-hidden bg-[color:var(--journal-warm-bg)]"
        }`}
        style={
          mobileCardLayout
            ? {
                // Room to scroll the last line above the writing bar.
                paddingBottom: writingBarClearancePx,
              }
            : undefined
        }
      >
        {fromThemeBar ? (
          <div className={mobileCardLayout ? "max-md:hidden" : ""}>
            {fromThemeBar}
          </div>
        ) : null}
        <div
          className={`flex shrink-0 flex-col ${
            mobileCardLayout
              ? `journal-entry-paper journal-entry-paper-until-sm max-sm:mx-3 max-sm:mt-1 max-sm:rounded-t-[18px] max-sm:border max-sm:border-b-0 max-sm:border-border max-sm:bg-card sm:border-b sm:border-border`
              : "border-b border-border"
          }`}
          onMouseDown={(e) => {
            if (!mobileCardLayout) return;
            const t = e.target as HTMLElement;
            // Tapping header chrome (not inputs) closes the keyboard.
            if (
              t.closest("input, textarea, button, a, [contenteditable='true']")
            ) {
              return;
            }
            hideSoftwareKeyboard();
          }}
        >
          {bodyOnly && headerBefore ? (
            <div
              className={`relative px-7 pb-2 pt-3 ${
                mobileCardLayout ? "max-sm:px-4 max-sm:pb-2 max-sm:pt-3.5" : ""
              }`}
            >
              {headerBefore}
            </div>
          ) : null}
          <div
            className={`relative flex items-start gap-2 px-7 pb-3 pt-3 ${
              mobileCardLayout ? "max-sm:flex-col max-sm:gap-2 max-sm:px-4 max-sm:pb-2 max-sm:pt-3.5" : ""
            } ${bodyOnly ? "hidden" : ""}`}
          >
            {mobileCardLayout ? (
              <div className="hidden w-full items-center gap-2 max-sm:flex">
                <div className="relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                  <button
                    type="button"
                    className="min-w-0 cursor-pointer truncate whitespace-nowrap text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#8A6424]"
                    onClick={() => {
                      const el = dateInputRef.current;
                      if (!el) return;
                      try {
                        el.showPicker?.();
                      } catch {
                        el.click();
                      }
                    }}
                  >
                    <time dateTime={entryDate} className="truncate">
                      {formatJournalEntryCardDate(entryDate)}
                    </time>
                  </button>
                  {onEntryDateChange ? (
                    <input
                      ref={dateInputRef}
                      type="date"
                      value={isoToDateInput(entryDate)}
                      onChange={(ev) => {
                        const iso = dateInputToIso(ev.target.value);
                        if (iso) onEntryDateChange(iso);
                      }}
                      className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                      tabIndex={-1}
                      aria-label="Entry date"
                    />
                  ) : null}
                </div>
                {renderSyncStatus()}
                {showEntryMenu ? (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-label="Entry actions"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen((v) => !v)}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-accent-soft/50 hover:text-foreground"
                    >
                      <IconMore />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="min-w-0 flex-1 max-sm:w-full">
              {!hideCreatedDate && !mobileCardLayout ? (
                <div className="mb-1">{entryDateControl}</div>
              ) : null}
              {/* Desktop / sm+: keep prior date control when hideCreatedDate is false. */}
              {!hideCreatedDate && mobileCardLayout ? (
                <div className="mb-1 max-sm:hidden">{entryDateControl}</div>
              ) : null}
              {hideCreatedDate && (syncStatusLabel || syncStatusCanRetry) ? (
                <div
                  className={`mb-1 ${mobileCardLayout ? "max-sm:hidden" : ""}`}
                >
                  {renderSyncStatus()}
                </div>
              ) : null}
              <label className="block">
                <span className="sr-only">Title</span>
                <input
                  type="text"
                  value={entryTitle}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    setEntryTitle(v);
                    onTitleChange(v);
                  }}
                  onBlur={() => onContentBlur?.()}
                  placeholder={titlePlaceholder}
                  autoComplete="off"
                  className={`w-full border-0 border-b border-transparent bg-transparent px-0 py-0.5 font-display font-normal tracking-tight text-foreground outline-none ring-0 placeholder:text-muted/35 focus:border-border ${
                    mobileCardLayout
                      ? "text-[26px] max-sm:text-[28px] max-sm:placeholder:text-muted/35"
                      : "text-[26px]"
                  }`}
                />
              </label>
              {headerBefore ? <div className="mt-2">{headerBefore}</div> : null}
              {headerAfter ? <div className="mt-2">{headerAfter}</div> : null}
            </div>
            {showEntryMenu ? (
              <div
                ref={menuRef}
                className={`relative flex shrink-0 items-center gap-2 ${
                  hideCreatedDate ? "self-center" : "self-start pt-1"
                } ${entryMenuClassName ?? ""} ${
                  mobileCardLayout ? "max-sm:hidden" : ""
                }`}
              >
                <button
                  type="button"
                  aria-label="Entry actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-accent-soft/50 hover:text-foreground"
                >
                  <IconMore />
                </button>
              </div>
            ) : null}
            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-4 top-12 z-30 min-w-[12.5rem] rounded-xl border border-border bg-card py-1 shadow-lg max-sm:right-3 max-sm:top-11 sm:right-7 sm:top-14"
              >
                {entryMenuBefore}
                {onConnectLifeArea ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onConnectLifeArea();
                    }}
                    className={menuItemClass}
                  >
                    {connectLifeAreaLabel}
                  </button>
                ) : null}
                {onGenerateMeditation ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onGenerateMeditation();
                    }}
                    className={menuItemClass}
                  >
                    Create meditation
                  </button>
                ) : null}
                {onDelete ? (
                  <>
                    {onConnectLifeArea ||
                    onGenerateMeditation ||
                    entryMenuBefore ? (
                      <div className="my-1 border-t border-border" />
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete();
                      }}
                      className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft/40"
                    >
                      Delete entry
                    </button>
                  </>
                ) : null}
                <div className="my-1 border-t border-border" />
                <p className="px-3 py-2 text-[11px] leading-snug text-muted">
                  Created {formatJournalEntryDate(createdAt)}
                  {" · "}
                  Last edited {formatJournalEntryDate(updatedAt)}
                </p>
              </div>
            ) : null}
          </div>
          {belowHeader ? (
            <div
              className={`px-7 pb-3 ${
                mobileCardLayout ? "max-sm:px-4 max-sm:pb-2" : ""
              }`}
            >
              {belowHeader}
            </div>
          ) : null}
          {mobileCardLayout ? (
            <div
              className={`mx-4 hidden h-px max-sm:block ${
                bodyFocused ? "bg-[#8A6424]/70]" : "bg-border"
              }`}
              aria-hidden
            />
          ) : null}
        {/* sm+: full toolbar — recording bar replaces tools while capturing */}
        <div className="hidden items-center gap-1 border-t border-border px-3 py-2 sm:flex">
          {voiceRecording ? (
            <div className="h-9 w-full min-w-0">{recordingBarInner}</div>
          ) : (
            <>
            {transcribeApiBase ? (
              <>
                <button
                  type="button"
                  title="Record voice"
                  aria-label="Record voice"
                  disabled={voiceBusy}
                  onClick={() => {
                    if (voiceBusy) return;
                    void startVoiceRecording();
                  }}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full accent-fill-gradient text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <IconMic />
                </button>
                <span className="mx-1 h-6 w-px bg-border" aria-hidden />
              </>
            ) : null}
            <ToolbarBtn
              label="Bold"
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <span className="font-bold">B</span>
            </ToolbarBtn>
            <ToolbarBtn
              label="Italic"
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <span className="italic">I</span>
            </ToolbarBtn>
            <ToolbarBtn
              label="Subscript"
              active={editor.isActive("subscript")}
              onClick={() => editor.chain().focus().toggleSubscript().run()}
            >
              <span className="text-[13px] font-semibold leading-none">
                X<sub className="text-[9px]">2</sub>
              </span>
            </ToolbarBtn>
            <ToolbarBtn
              label="Superscript"
              active={editor.isActive("superscript")}
              onClick={() => editor.chain().focus().toggleSuperscript().run()}
            >
              <span className="text-[13px] font-semibold leading-none">
                X<sup className="text-[9px]">2</sup>
              </span>
            </ToolbarBtn>
            <span className="mx-1 h-6 w-px bg-border" aria-hidden />
            <label className="sr-only" htmlFor="journal-text-style">
              Text style
            </label>
            <select
              id="journal-text-style"
              aria-label="Text style"
              value={
                editor.isActive("heading", { level: 2 })
                  ? "header"
                  : editor.isActive("heading", { level: 3 })
                    ? "subheader"
                    : "body"
              }
              onChange={(e) => {
                const v = e.target.value;
                const chain = editor.chain().focus();
                if (v === "header") {
                  chain.setHeading({ level: 2 }).run();
                  return;
                }
                if (v === "subheader") {
                  chain.setHeading({ level: 3 }).run();
                  return;
                }
                chain.setParagraph().run();
              }}
              className="cursor-pointer rounded-lg border border-border bg-transparent py-1.5 pl-2 pr-6 text-base font-semibold text-muted outline-none hover:bg-accent-soft/50 hover:text-foreground"
            >
              <option value="body">Body</option>
              <option value="header">Header</option>
              <option value="subheader">Subheader</option>
            </select>
            <span className="mx-1 h-6 w-px bg-border" aria-hidden />
            <ToolbarBtn
              label="Bullet list"
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Numbered list"
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <span className="mx-1 h-6 w-px bg-border" aria-hidden />
            <ToolbarBtn
              label="Photo"
              onClick={() => photoInputRef.current?.click()}
            >
              <ImageIcon aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <span className="mx-1 h-6 w-px bg-border" aria-hidden />
            <ToolbarBtn
              label="Undo"
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2 aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Redo"
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2 aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <button
              type="button"
              onClick={() => setPromptsOpen((open) => !open)}
              aria-pressed={promptsOpen}
              style={PRIMARY_ACCENT_FILL_STYLE}
              className="ml-auto inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full accent-fill-gradient px-3 text-[13px] font-semibold text-on-accent transition-opacity hover:opacity-90"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M9.5 9.5a2.5 2.5 0 015 0c0 1.7-2.5 2-2.5 3.5M12 17h.01" />
              </svg>
              {promptsButtonLabel}
            </button>
            </>
          )}
        </div>
        {/* Mobile in-page toolbar — superseded by JournalMobileWritingBar when
            mobileCardLayout is on (consciously-journal-entry-mobile).
        <div className="border-t border-border sm:hidden">…</div>
        */}
        {!mobileCardLayout ? (
          <div className="border-t border-border sm:hidden">
            <div className="flex flex-nowrap items-center gap-1 overflow-x-auto px-3 py-2">
              {voiceRecording ? (
                <div className="h-9 w-full min-w-0">{recordingBarInner}</div>
              ) : (
                <>
              {micButton}
              {micButton ? (
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
              ) : null}
              <ToolbarBtn
                label="Bold"
                active={editor.isActive("bold")}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <span className="font-bold">B</span>
              </ToolbarBtn>
              <ToolbarBtn
                label="Italic"
                active={editor.isActive("italic")}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <span className="italic">I</span>
              </ToolbarBtn>
              <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
              <ToolbarBtn
                label="More formatting"
                active={toolbarMoreOpen}
                onClick={() => setToolbarMoreOpen((v) => !v)}
              >
                <IconDotsHorizontal />
              </ToolbarBtn>
              <button
                type="button"
                onClick={() => setPromptsOpen((open) => !open)}
                aria-pressed={promptsOpen}
                style={PRIMARY_ACCENT_FILL_STYLE}
                className="ml-auto inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full accent-fill-gradient px-3 text-[13px] font-semibold text-on-accent transition-opacity hover:opacity-90"
              >
                {promptsButtonLabel}
              </button>
                </>
              )}
            </div>
            {toolbarMoreOpen ? (
              <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-t border-border px-3 py-2">
                <ToolbarBtn
                  label="Subscript"
                  active={editor.isActive("subscript")}
                  onClick={() => editor.chain().focus().toggleSubscript().run()}
                >
                  <span className="text-[13px] font-semibold leading-none">
                    X<sub className="text-[9px]">2</sub>
                  </span>
                </ToolbarBtn>
                <ToolbarBtn
                  label="Superscript"
                  active={editor.isActive("superscript")}
                  onClick={() =>
                    editor.chain().focus().toggleSuperscript().run()
                  }
                >
                  <span className="text-[13px] font-semibold leading-none">
                    X<sup className="text-[9px]">2</sup>
                  </span>
                </ToolbarBtn>
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
                <ToolbarBtn
                  label="Heading 2"
                  active={editor.isActive("heading", { level: 2 })}
                  onClick={() =>
                    editor.chain().focus().toggleHeading({ level: 2 }).run()
                  }
                >
                  <span className="font-semibold">H2</span>
                </ToolbarBtn>
                <ToolbarBtn
                  label="Heading 3"
                  active={editor.isActive("heading", { level: 3 })}
                  onClick={() =>
                    editor.chain().focus().toggleHeading({ level: 3 }).run()
                  }
                >
                  <span className="font-semibold">H3</span>
                </ToolbarBtn>
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
                <ToolbarBtn
                  label="Bullet list"
                  active={editor.isActive("bulletList")}
                  onClick={() =>
                    editor.chain().focus().toggleBulletList().run()
                  }
                >
                  <List aria-hidden className="size-4" strokeWidth={2} />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Numbered list"
                  active={editor.isActive("orderedList")}
                  onClick={() =>
                    editor.chain().focus().toggleOrderedList().run()
                  }
                >
                  <ListOrdered aria-hidden className="size-4" strokeWidth={2} />
                </ToolbarBtn>
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
                <ToolbarBtn
                  label="Photo"
                  onClick={() => photoInputRef.current?.click()}
                >
                  <ImageIcon aria-hidden className="size-4" strokeWidth={2} />
                </ToolbarBtn>
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
                <ToolbarBtn
                  label="Undo"
                  onClick={() => editor.chain().focus().undo().run()}
                >
                  <Undo2 aria-hidden className="size-4" strokeWidth={2} />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Redo"
                  onClick={() => editor.chain().focus().redo().run()}
                >
                  <Redo2 aria-hidden className="size-4" strokeWidth={2} />
                </ToolbarBtn>
              </div>
            ) : null}
          </div>
        ) : null}
        {mobileCardLayout && toolbarMoreOpen ? (
          <div className="mx-3 flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card px-3 py-2 sm:hidden">
            <ToolbarBtn
              label="Subscript"
              active={editor.isActive("subscript")}
              onClick={() => editor.chain().focus().toggleSubscript().run()}
            >
              <span className="text-[13px] font-semibold leading-none">
                X<sub className="text-[9px]">2</sub>
              </span>
            </ToolbarBtn>
            <ToolbarBtn
              label="Superscript"
              active={editor.isActive("superscript")}
              onClick={() => editor.chain().focus().toggleSuperscript().run()}
            >
              <span className="text-[13px] font-semibold leading-none">
                X<sup className="text-[9px]">2</sup>
              </span>
            </ToolbarBtn>
            <ToolbarBtn
              label="Bullet list"
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Numbered list"
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Photo"
              onClick={() => photoInputRef.current?.click()}
            >
              <ImageIcon aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Undo"
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2 aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Redo"
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2 aria-hidden className="size-4" strokeWidth={2} />
            </ToolbarBtn>
            {keyboardOpen ? (
              <>
                <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
                <button
                  type="button"
                  onClick={() => {
                    setToolbarMoreOpen(false);
                    setPromptsOpen(true);
                  }}
                  style={PRIMARY_ACCENT_FILL_STYLE}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full accent-fill-gradient px-3 text-[13px] font-semibold text-on-accent"
                >
                  {promptsButtonLabel}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        {/* Recording hint superseded by recording bar (voice-notes-v2)
        {voiceRecording ? (
          <div className="border-t border-border px-4 py-2 text-xs">
            <span className="font-medium text-accent-link">
              Recording… tap the mic again to place the clip.
            </span>
          </div>
        ) : null}
        */}
        {voiceError ? (
          <div className="border-t border-border px-4 py-2 text-xs">
            <span className="text-danger">{voiceError}</span>
          </div>
        ) : null}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(ev) => {
            const file = ev.target.files?.[0];
            ev.target.value = "";
            if (!file) return;
            void compressImageFileToJpegDataUrl(file)
              .then((src) => {
                editor.chain().focus().setJournalImage({ src, alt: "" }).run();
              })
              .catch((e) => {
                setVoiceError(
                  e instanceof Error ? e.message : "Could not add that photo",
                );
              });
          }}
        />
      </div>
      <div
        className={`min-h-0 ${
          mobileCardLayout
            ? "journal-entry-paper journal-entry-paper-until-sm max-sm:mx-3 max-sm:mb-3 max-sm:min-h-[12rem] max-sm:flex-1 max-sm:overflow-visible max-sm:rounded-b-[18px] max-sm:border max-sm:border-t-0 max-sm:border-border max-sm:bg-card sm:flex-1 sm:overflow-y-auto sm:overscroll-contain"
            : "flex-1 overflow-y-auto overscroll-contain"
        }`}
        onMouseDown={(e) => {
          if (!mobileCardLayout || !editor) return;
          const target = e.target as HTMLElement;
          // Tap empty card chrome (not already in the prose) → focus end.
          if (target.closest(".ProseMirror")) return;
          e.preventDefault();
          editor.commands.focus("end");
        }}
        onTouchStart={(e) => {
          if (!mobileCardLayout) return;
          const t = e.touches[0];
          if (!t) return;
          const el = entryScrollRef.current ?? e.currentTarget;
          el.dataset.kbDismissY = String(t.clientY);
          el.dataset.kbDismissScroll = String(el.scrollTop);
          el.dataset.kbDismissed = "0";
        }}
        onTouchMove={(e) => {
          if (!mobileCardLayout) return;
          const el = entryScrollRef.current ?? e.currentTarget;
          if (el.dataset.kbDismissed === "1") return;
          const startY = Number(el.dataset.kbDismissY ?? "");
          const startScroll = Number(el.dataset.kbDismissScroll ?? "");
          const t = e.touches[0];
          if (!t || !Number.isFinite(startY)) return;
          const dy = t.clientY - startY;
          // Pack: finger scroll while typing must not dismiss. Only a clear
          // pull-down past the top closes the keyboard.
          if (dy > 72 && startScroll <= 2) {
            const active = document.activeElement;
            const editing =
              active instanceof HTMLElement &&
              (active.isContentEditable ||
                active.tagName === "TEXTAREA" ||
                active.tagName === "INPUT");
            if (!editing) return;
            el.dataset.kbDismissed = "1";
            hideSoftwareKeyboard();
          }
        }}
      >
        <JournalTranscribeApiContext.Provider value={transcribeApiBase}>
          <EditorContent
            editor={editor}
            className={
              mobileCardLayout
                ? "max-sm:min-h-[10rem] max-sm:[&_.ProseMirror]:min-h-[10rem] max-sm:[&_.ProseMirror]:px-4 max-sm:[&_.ProseMirror]:py-4 max-sm:[&_.ProseMirror]:text-[16px] max-sm:[&_.ProseMirror]:leading-[1.7] max-sm:[&_p.is-editor-empty:first-child::before]:text-muted/55"
                : undefined
            }
          />
          {/* Live VoiceNote partial — overlay only (never TipTap / never saved). */}
          {voiceRecording && livePreviewText ? (
            <p
              className={`pointer-events-none select-none px-7 pb-3 text-base leading-[1.85] ${
                mobileCardLayout
                  ? "max-sm:px-4 max-sm:text-[16px] max-sm:leading-[1.7]"
                  : ""
              }`}
              aria-live="polite"
            >
              <em className="journal-voice-live">{livePreviewText}</em>
            </p>
          ) : null}
        </JournalTranscribeApiContext.Provider>
        {/* Empty-entry suggestions stay in the tree but are not shown.
            New entry opens blank; prompts come from the Prompts control.
        {bodyEmpty && emptyBodyPrompts && emptyBodyPrompts.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-7 pb-3 pt-1">
            {emptyBodyPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  const ed = editorRef.current ?? editor;
                  if (!ed) return;
                  ed
                    .chain()
                    .focus()
                    .insertContent(`<p>${prompt}</p><p></p>`)
                    .run();
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] text-foreground transition-colors hover:border-accent/40"
              >
                <span className="text-accent-link" aria-hidden>
                  ✦
                </span>
                {prompt}
              </button>
            ))}
          </div>
        ) : null}
        */}
        {afterBody ? (
          <div
            className={`px-7 pb-4 ${
              mobileCardLayout ? "max-sm:px-4 max-sm:pb-3" : ""
            }`}
          >
            {afterBody}
          </div>
        ) : null}
        {children ? (
          <div
            className={`px-7 pb-4 ${
              mobileCardLayout ? "max-sm:hidden" : ""
            }`}
          >
            {children}
          </div>
        ) : null}
        {/* Floating "Add a tag" field removed on mobile — tags via pill row.
            {children} */}
      </div>
      {bottomBar ? (
        <div className="shrink-0 border-t-[0.5px] border-border px-6 py-3">
          {bottomBar}
        </div>
      ) : null}
      {promptsOpen ? (
        <JournalPromptsPanel
          sources={
            promptSources ?? {
              areas: [],
              values: [],
              healItems: [],
              linkedRefIds: [],
              meditations: [],
            }
          }
          usedIds={new Set(usedPromptIds)}
          fixedPrompts={fixedPrompts}
          title={promptsButtonLabel}
          onClose={() => setPromptsOpen(false)}
          onPick={(prompt) => {
            const ed = editorRef.current ?? editor;
            if (!ed) return;
            if (fixedPrompts) {
              ed.chain().focus().insertContent(`<p>${prompt.text}</p>`).run();
              setUsedPromptIds((ids) =>
                ids.includes(prompt.id) ? ids : [...ids, prompt.id],
              );
            } else if (usedPromptIds.includes(prompt.id)) {
              ed.commands.focusJournalPrompt(prompt.id);
            } else {
              ed.commands.insertJournalPrompt({
                promptId: prompt.id,
                template: prompt.template,
                name: prompt.name,
              });
            }
            setPromptsOpen(false);
          }}
        />
      ) : null}
      {writingBarPortal}
      </div>
    </div>
  );
}

function IconMore({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      aria-hidden
    >
      <circle cx="12" cy="5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="19" r="1.75" />
    </svg>
  );
}

function IconDotsHorizontal({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      aria-hidden
    >
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  );
}

function IconMic({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}

function ToolbarBtn({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ?? false}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
        disabled
          ? "cursor-not-allowed opacity-50"
          : active
            ? "cursor-pointer bg-selected text-on-selected"
            : "cursor-pointer text-muted hover:bg-accent-soft/50 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
