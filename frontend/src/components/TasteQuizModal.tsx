import { useEffect, useRef, useState } from 'react';
import { Heart, Loader2, X } from 'lucide-react';
import { ApiError } from '../lib/api';
import { useWears } from '../lib/auth';
import {
  COLOR_POINTS,
  fetchTasteAnswers,
  lookPagesFor,
  lookPicture,
  saveTasteAnswers,
  type ColorPreference,
} from '../lib/tasteQuiz';

const TITLES = [
  'Which looks would you wear?',
  'And which of these?',
  'More of these?',
  'What about these?',
  'Almost done',
];

const titleClass =
  'text-balance text-center text-[28px] font-normal leading-tight text-stone-800 outline-none sm:text-[38px]';
const mainButtonClass =
  'flex min-h-[46px] items-center justify-center gap-2 bg-stone-800 px-8 text-[15px] text-white transition-colors hover:bg-stone-700 disabled:bg-stone-300';

/** The pop-up that learns the user's taste: a line from color to neutrals, then looks to pick. */
export function TasteQuizModal({
  onClose,
  onAddLooks,
}: {
  onClose: () => void;
  onAddLooks: () => void;
}) {
  const pages = lookPagesFor(useWears());
  const end = pages.length + 1;
  // 0 is the color line, then one step per page of looks, then the end screen.
  const [step, setStep] = useState(0);
  const [color, setColor] = useState<ColorPreference | null>(null);
  const [liked, setLiked] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const looks: string[] | undefined = pages[step - 1];
  const picked = looks?.filter((look) => liked.includes(look)).length ?? 0;

  // Start from the earlier answers, so changing them does not mean starting over.
  useEffect(() => {
    let active = true;
    fetchTasteAnswers()
      .then((answers) => {
        if (!active) return;
        setColor(answers.color_preference);
        setLiked(answers.liked_looks);
      })
      .catch((caught) => console.error('Error loading the taste quiz answers:', caught))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  // Each step starts at the top, and screen readers read its title.
  useEffect(() => {
    titleRef.current?.focus();
  }, [step, loading]);

  const toggle = (look: string) =>
    setLiked((prev) =>
      prev.includes(look) ? prev.filter((other) => other !== look) : [...prev, look],
    );

  const next = async () => {
    if (step === pages.length) {
      setSaving(true);
      setError('');
      try {
        // Only looks the user saw: they may have changed which clothes they wear.
        const seen = pages.flat().filter((look) => liked.includes(look));
        await saveTasteAnswers({ color_preference: color, liked_looks: seen });
        setLiked(seen);
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : 'Something went wrong.');
        return;
      } finally {
        setSaving(false);
      }
    }
    setStep(step + 1);
  };

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Taste quiz"
    >
      <div className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm" />
      <div className="relative flex max-h-full w-full max-w-[1200px] flex-col bg-white text-[15px] text-stone-600 shadow-xl">
        <div className="flex items-center gap-4 px-4 pt-4 sm:px-7">
          <div className="flex flex-1 gap-1.5" aria-hidden="true">
            {Array.from({ length: end }, (_, index) => (
              <span
                key={index}
                className={`h-[3px] flex-1 transition-colors ${index <= step ? 'bg-stone-800' : 'bg-stone-200'}`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center text-stone-500 transition-colors hover:text-stone-800"
          >
            <X className="h-5 w-5" strokeWidth={1.25} />
          </button>
        </div>

        {loading ? (
          <div className="flex h-72 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-stone-400" strokeWidth={1.5} />
          </div>
        ) : (
          <>
            <div key={step} className="flex-1 overflow-y-auto px-4 pb-6 pt-2 sm:px-7">
              {step === 0 && (
                <>
                  <h2 ref={titleRef} tabIndex={-1} className={titleClass}>
                    Help us understand your taste
                  </h2>
                  <p className="mt-2 text-center">
                    One quick question, then just pick the looks you like.
                  </p>
                  <ColorLine value={color} onChange={setColor} />
                </>
              )}

              {looks && (
                <>
                  <h2 ref={titleRef} tabIndex={-1} className={titleClass}>
                    {step === pages.length ? 'Last round' : TITLES[step - 1]}
                  </h2>
                  <p className="mb-5 mt-2 text-center">Pick as many as you like.</p>
                  <div
                    className={`grid justify-center gap-3.5 p-0.5 ${
                      looks.length === 10
                        ? 'grid-cols-[repeat(2,minmax(0,260px))] lg:grid-cols-[repeat(5,minmax(0,215px))]'
                        : 'grid-cols-[repeat(2,minmax(0,260px))] md:grid-cols-[repeat(4,minmax(0,215px))]'
                    }`}
                  >
                    {looks.map((look, index) => {
                      const selected = liked.includes(look);
                      return (
                        <button
                          key={look}
                          type="button"
                          aria-label={`Look ${index + 1}`}
                          aria-pressed={selected}
                          onClick={() => toggle(look)}
                          className={`group relative aspect-[3/4] overflow-hidden bg-stone-50 focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:ring-offset-2 ${
                            selected ? 'outline outline-2 outline-offset-2 outline-stone-800' : ''
                          }`}
                        >
                          <img
                            src={lookPicture(look)}
                            alt=""
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                          {selected && (
                            <span className="absolute right-2 top-2 flex h-[30px] w-[30px] items-center justify-center rounded-full bg-stone-800 text-white">
                              <Heart className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {step === end && (
                <div className="flex flex-col items-center py-6">
                  <h2 ref={titleRef} tabIndex={-1} className={titleClass}>
                    Thank you, that helps a lot
                  </h2>
                  <p className="mb-6 mt-2 text-center">
                    Want to show us more? Upload pictures of looks you love.
                  </p>
                  <div className="mb-7 flex w-full max-w-[620px] justify-center gap-2.5">
                    {liked.slice(0, 5).map((look) => (
                      <img
                        key={look}
                        src={lookPicture(look)}
                        alt=""
                        className="aspect-[3/4] w-[105px] min-w-0 object-cover"
                      />
                    ))}
                  </div>
                  <div className="flex w-full flex-col justify-center gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[46px] border border-stone-800 px-8 transition-colors hover:bg-stone-50"
                    >
                      Go to my closet
                    </button>
                    <button type="button" onClick={onAddLooks} className={mainButtonClass}>
                      Upload looks I love
                    </button>
                  </div>
                </div>
              )}
            </div>

            {step < end && (
              <div className="flex items-center justify-between gap-3 border-t border-stone-100 px-4 py-4 sm:px-7">
                <button
                  type="button"
                  onClick={step === 0 ? onClose : () => setStep(step - 1)}
                  disabled={saving}
                  className="min-h-[46px] px-2 transition-colors hover:text-stone-900"
                >
                  {step === 0 ? 'Skip for now' : 'Back'}
                </button>
                <p
                  role="status"
                  className={`text-center text-[13px] ${error ? 'text-red-700' : 'text-stone-500'}`}
                >
                  {error || (looks && (picked ? `${picked} selected` : 'Pick at least one'))}
                </p>
                <button
                  type="button"
                  onClick={() => void next()}
                  disabled={saving || (looks ? picked === 0 : color === null)}
                  className={mainButtonClass}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />}
                  {step === pages.length ? 'Finish' : 'Next'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ColorLine({
  value,
  onChange,
}: {
  value: ColorPreference | null;
  onChange: (value: ColorPreference) => void;
}) {
  const chosen = COLOR_POINTS.find((point) => point.value === value);
  return (
    <fieldset className="mx-auto mb-7 mt-7 max-w-[560px]">
      <legend className="mb-8 w-full text-center font-medium text-stone-800">
        Do you dress colorful or neutral?
      </legend>
      <div className="flex justify-between text-[14px]">
        <span>Prefer color</span>
        <span>Prefer neutrals</span>
      </div>
      <div className="relative -mx-4 flex justify-between before:absolute before:inset-x-[22px] before:top-[21px] before:h-0.5 before:bg-[#cfc3b6] sm:-mx-[22px]">
        {COLOR_POINTS.map((point) => (
          <label
            key={point.value}
            className="group relative flex h-11 w-11 cursor-pointer items-center justify-center"
          >
            <input
              type="radio"
              name="color-preference"
              aria-label={point.name}
              checked={value === point.value}
              onChange={() => onChange(point.value)}
              className="peer sr-only"
            />
            <span
              className={`rounded-full transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-stone-400 peer-focus-visible:ring-offset-2 ${
                value === point.value
                  ? 'h-6 w-6 border-2 border-[#8a7866] bg-white shadow-md'
                  : 'h-2.5 w-2.5 bg-[#cfc3b6] group-hover:scale-125 group-hover:bg-[#8a7866]'
              }`}
            />
            <span className="pointer-events-none absolute bottom-[42px] left-1/2 z-10 hidden w-max max-w-[210px] -translate-x-1/2 bg-stone-800 px-3 py-2 text-center text-[13px] leading-snug text-white opacity-0 transition-opacity group-hover:opacity-100 sm:block">
              {point.meaning}
            </span>
          </label>
        ))}
      </div>
      <p aria-live="polite" className="mt-1 min-h-[46px] text-center sm:min-h-[23px]">
        {chosen ? (
          <>
            <span className="font-medium text-stone-800">{chosen.name}.</span> {chosen.meaning}
          </>
        ) : (
          'Choose a point on the line'
        )}
      </p>
    </fieldset>
  );
}
