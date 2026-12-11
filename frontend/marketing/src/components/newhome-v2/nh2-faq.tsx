"use client";

import { useId, useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

const FAQ = [
  [
    "Is it therapy?",
    "No. It’s a place to reflect, set your mindset and work through things in your own words. If you’re struggling, please talk to a professional.",
  ],
  ["Do I have to talk out loud?", "No. Everything can be typed. Talking is just quicker."],
  [
    "Do I need to be into meditation?",
    "No. Meditations can be short and reflective, and Journal, Manifest and Heal work on their own.",
  ],
  [
    "Is there a free trial?",
    "You can look around a full account before you sign up. Plans are monthly.",
  ],
  ["Can I cancel?", "Yes, any time. Your plan runs to the end of the month you’ve paid for."],
  ["iPhone or Android?", "Both. Coming soon to the App Store and Google Play."],
] as const;

/**
 * Desktop: every answer beside its question. Mobile: accordion, one open at a
 * time. Until hydration (or with JS off) mobile shows every answer.
 */
export function Nh2Faq() {
  const baseId = useId();
  const enhanced = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const [open, setOpen] = useState(0);

  return (
    <div className={`nh2-faq-list${enhanced ? " nh2-faq--js" : ""}`}>
      {FAQ.map(([question, answer], index) => {
        const answerId = `${baseId}-a${index}`;
        const isOpen = open === index;
        return (
          <div key={question} className="nh2-faq-item">
            <h3 className="nh2-faq-q">
              <span>{question}</span>
              <button
                type="button"
                className="nh2-faq-toggle"
                aria-expanded={isOpen}
                aria-controls={answerId}
                onClick={() => setOpen(isOpen ? -1 : index)}
              >
                {question}
                <span className="nh2-faq-sign" aria-hidden>
                  {isOpen ? "−" : "+"}
                </span>
              </button>
            </h3>
            <p id={answerId} className={`nh2-faq-a${isOpen ? " is-open" : ""}`}>
              {answer}
            </p>
          </div>
        );
      })}
    </div>
  );
}
