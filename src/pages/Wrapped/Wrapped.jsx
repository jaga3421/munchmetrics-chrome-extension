import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ArrowRight, Film, RotateCcw, Share2, X } from 'lucide-react';
import { buildWrappedScore } from '../../helpers/wrappedScore';
import { mountWrappedFilm, primeWrappedSoundtrack } from './film';
import { NAME_LIMIT, normalizeWrappedName } from './name';
import { loadSavedWrappedVideo } from './videoStore';
import './wrapped.css';

const services = {
  s: { label: 'Swiggy', url: 'https://www.swiggy.com/' },
  z: { label: 'Zomato', url: 'https://www.zomato.com/' },
};

const WRAPPED_NAME_KEY = 'munchmetricsWrappedName';

function readSavedName() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    return new Promise((resolve) =>
      chrome.storage.local.get(WRAPPED_NAME_KEY, (value) =>
        resolve(normalizeWrappedName(value?.[WRAPPED_NAME_KEY] || ''))
      )
    );
  }
  try {
    return Promise.resolve(
      normalizeWrappedName(localStorage.getItem(WRAPPED_NAME_KEY) || '')
    );
  } catch (_) {
    return Promise.resolve('');
  }
}

function saveName(value) {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    return new Promise((resolve) =>
      chrome.storage.local.set({ [WRAPPED_NAME_KEY]: value }, resolve)
    );
  }
  try {
    localStorage.setItem(WRAPPED_NAME_KEY, value);
  } catch (_) {}
  return Promise.resolve();
}

function FilmPlayer({ run, onSavedVideo }) {
  const root = useRef(null);
  const videoRef = useRef(null);
  const urlRef = useRef(null);
  const [render, setRender] = useState({ phase: 'preparing', remaining: run.duration });
  useLayoutEffect(
    () => {
      const cleanup = mountWrappedFilm(
        root.current,
        run.score,
        run.name,
        run.seconds,
        run.gesture,
        {
          onVideoProgress: (remaining) =>
            setRender({ phase: 'preparing', remaining }),
          onVideoReady: ({ url, filename, stored, year, name }) => {
            urlRef.current = url;
            if (videoRef.current) videoRef.current.src = url;
            setRender({ phase: 'ready', remaining: 0, url, filename, stored });
            if (stored) onSavedVideo?.({ year, filename, name });
          },
          onVideoError: (message) =>
            setRender({ phase: 'error', remaining: 0, message }),
        }
      );
      return () => {
        cleanup?.();
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      };
    },
    // The renderer is mounted once per recap. Video URLs are revoked on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run]
  );
  const download = () => {
    if (!render.url) return;
    const link = document.createElement('a');
    link.href = render.url;
    link.download = render.filename;
    link.click();
  };
  const countdown = (value) => {
    const minutes = Math.floor(value / 60);
    const secondsLeft = String(value % 60).padStart(2, '0');
    return minutes ? `${minutes}:${secondsLeft}` : `${secondsLeft}s`;
  };
  return (
    <div className="wrapped-player">
      <div className="wrapped-film" ref={root}>
        <canvas
          width="720"
          height="1280"
          role="img"
          aria-describedby="wrapped-transcript"
          hidden={Boolean(render.url)}
        >
          Wrapped order recap.
        </canvas>
        <video
          ref={videoRef}
          className="wrapped-rendered-video"
          controls
          playsInline
          preload="metadata"
          hidden={!render.url}
          aria-label="Your Munchmetrics Wrapped video"
        />
        <p id="wrapped-transcript" className="wrapped-transcript wrapped-sr" />
        <progress
          className="wrapped-sr"
          aria-label="Film progress"
          max="100"
          value="0"
        />
        <div className="wrapped-actions" hidden>
          <button
            type="button"
            className="wrapped-share"
            aria-label="Share Wrapped"
          >
            <Share2 size={20} />
          </button>
          <button
            type="button"
            className="wrapped-replay"
            aria-label="Replay Wrapped"
          >
            <RotateCcw size={21} />
          </button>
        </div>
        <div
          className="wrapped-share-sheet"
          role="group"
          aria-label="Share the Wrapped poster"
          hidden
        >
          <img alt="Wrapped poster" />
          <div>
            <a>Save PNG</a>
            <button type="button" className="wrapped-share-done">
              Done
            </button>
          </div>
        </div>
        <p className="wrapped-sr" role="status" />
      </div>
      <div className="wrapped-video-download">
        <button
          type="button"
          className="wrapped-download-button"
          onClick={download}
          disabled={!render.url}
        >
          {render.url
            ? 'Download Video'
            : render.phase === 'error'
            ? 'Video not ready'
            : `Preparing video · ${countdown(render.remaining)}`}
        </button>
        <p role="status" aria-live="polite">
          {render.phase === 'ready'
            ? render.stored
              ? 'Video ready and saved on this device.'
              : 'Video ready to download. Local saving was unavailable.'
            : render.phase === 'error'
            ? render.message
            : 'Generating the video while the recap plays.'}
        </p>
      </div>
    </div>
  );
}

export default function Wrapped({
  zomatoOrders,
  swiggyOrders,
  loggedIn,
  onRefresh,
  isLocalPreview,
  autoOpen = false,
}) {
  const [active, setActive] = useState(false);
  const [run, setRun] = useState(null);
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [nameLoaded, setNameLoaded] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const seconds = 4;
  const [preparingAudio, setPreparingAudio] = useState(false);
  const [provider, setProvider] = useState('both');
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const [savedVideo, setSavedVideo] = useState(null);
  const dialog = useRef(null);
  const opener = useRef(null);
  const headerButton = useRef(null);
  const opened = useRef(false);
  const available = useMemo(
    () => buildWrappedScore({ zomatoOrders, swiggyOrders }),
    [zomatoOrders, swiggyOrders]
  );
  const choice = available.keys.length === 2 ? provider : 'both';
  const score = useMemo(() => {
    if (choice === 'both') return available;
    return buildWrappedScore(
      choice === 's' ? { swiggyOrders } : { zomatoOrders }
    );
  }, [available, choice, swiggyOrders, zomatoOrders]);
  const missing = Object.keys(services).filter(
    (key) => !available.keys.includes(key)
  );
  const sources = available.rows.map((row) => row.name).join(' + ');
  const summary =
    available.rows.length === 2
      ? 'Swiggy and Zomato orders are ready.'
      : score.orders
      ? isLocalPreview
        ? 'Continue with ' + sources + '.'
        : loggedIn[missing[0]]
        ? 'Continue with ' +
          sources +
          '. No ' +
          score.year +
          ' orders available from ' +
          services[missing[0]].label +
          '.'
        : 'Continue with ' +
          sources +
          ', or add ' +
          services[missing[0]].label +
          '.'
      : 'No ' + score.year + ' orders available.';

  function buildRun(personName, event) {
    return {
      score,
      name: personName,
      seconds,
      duration: 52,
      gesture: event?.nativeEvent || event || null,
    };
  }

  useEffect(() => {
    let alive = true;
    readSavedName().then((value) => {
      if (!alive) return;
      setSavedName(value);
      setName(value);
      setNameLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!nameLoaded || !autoOpen || opened.current) return;
    opened.current = true;
    opener.current = null;
    setActive(true);
  }, [autoOpen, nameLoaded]);

  useEffect(() => {
    if (!nameLoaded) return undefined;
    let current = true;
    loadSavedWrappedVideo()
      .then((record) => {
        if (current && record?.year === score.year) {
          setSavedVideo({
            year: record.year,
            filename: record.filename,
            name: record.name,
          });
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [nameLoaded, score.year]);

  useEffect(() => {
    if (!active) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => {
      (opener.current?.isConnected
        ? opener.current
        : headerButton.current
      )?.focus({ preventScroll: true });
    };
  }, [active]);

  function open(event) {
    opened.current = true;
    opener.current = event.currentTarget;
    setNotice('');
    setRun(null);
    setEditingName(false);
    setActive(true);
  }

  function close() {
    if (dialog.current?.open) dialog.current.close();
    setActive(false);
    setRun(null);
  }

  function submitName(event) {
    event.preventDefault();
    if (!score.orders) return;
    const normalized = normalizeWrappedName(name);
    if (normalized) {
      setSavedName(normalized);
      setName(normalized);
      setEditingName(false);
      saveName(normalized);
    }
    const nextRun = buildRun(normalized, event);
    setPreparingAudio(true);
    primeWrappedSoundtrack(event.nativeEvent || event).then((audioReady) => {
      if (!audioReady) {
        setNotice('The soundtrack could not load. The recap will play without music.');
      }
      setPreparingAudio(false);
      setRun(nextRun);
    });
  }

  function handleDialogClose() {
    setActive(false);
    setRun(null);
  }

  async function downloadSavedVideo() {
    try {
      const record = await loadSavedWrappedVideo();
      if (!record?.blob || record.year !== score.year) {
        setSavedVideo(null);
        setNotice('No saved recap video was found on this device.');
        return;
      }
      const url = URL.createObjectURL(record.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = record.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (_) {
      setNotice('The saved recap video could not be opened.');
    }
  }

  async function refresh() {
    setRefreshing(true);
    setNotice('');
    try {
      const results = await Promise.allSettled(missing.map(onRefresh));
      const failed = results.some((r) => r.status === 'rejected');
      const disconnected = results.some(
        (r) => r.status === 'fulfilled' && !r.value
      );
      setNotice(
        failed
          ? 'Some orders could not load. Try again.'
          : disconnected
          ? 'Sign in to the missing app, then refresh.'
          : 'Available orders refreshed.'
      );
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="wrapped-entry"
        ref={headerButton}
        onClick={open}
        aria-label={'Open ' + score.year + ' Wrapped'}
      >
        <Film size={17} aria-hidden /> {score.year} Recap
      </button>
      <dialog
        ref={dialog}
        className={'wrapped-dialog' + (run ? ' is-playing' : '')}
        aria-label={score.year + ' Recap'}
        onClose={handleDialogClose}
      >
          <button
            type="button"
            onClick={close}
            className="wrapped-exit"
            aria-label="Close Wrapped"
          >
            <X size={18} />
          </button>
          {run ? (
            <FilmPlayer
              run={run}
              onSavedVideo={(video) => setSavedVideo(video)}
            />
          ) : (
            <form
              className="wrapped-setup"
              onSubmit={submitName}
            >
              <h2>
                {score.orders > 0
                  ? `Your ${score.year} recap is ready`
                  : `Let's get your ${score.year} recap ready`}
              </h2>
              <p>
                {score.orders > 0
                  ? `Your ${score.rows.map((row) => row.name).join(' + ')} food story is ready. Add your name or nickname to make it feel like yours. We'll save it on this device for next time.`
                  : summary}
              </p>
              {available.keys.length === 2 && (
                <label className="wrapped-source">
                  Orders from
                  <select
                    value={choice}
                    onChange={(event) => setProvider(event.target.value)}
                  >
                    <option value="both">Swiggy + Zomato</option>
                    <option value="s">Swiggy only</option>
                    <option value="z">Zomato only</option>
                  </select>
                </label>
              )}
              {score.orders > 0 && (
                <>
                  {savedName && !editingName ? (
                    <div className="wrapped-saved-name">
                      <span>
                        Name saved on this device <strong>{savedName}</strong>
                      </span>
                      <button type="button" onClick={() => setEditingName(true)}>
                        Change
                      </button>
                    </div>
                  ) : (
                    <>
                      <label htmlFor="wrapped-name">What should we call you?</label>
                      <input
                        id="wrapped-name"
                        name="recap-name"
                        placeholder="Your name or nickname"
                        autoComplete="off"
                        aria-describedby="wrapped-name-limit"
                        value={name}
                        onChange={(e) =>
                          setName(
                            e.nativeEvent.isComposing
                              ? e.target.value
                              : normalizeWrappedName(e.target.value, false)
                          )
                        }
                        onCompositionEnd={(e) =>
                          setName(
                            normalizeWrappedName(e.currentTarget.value, false)
                          )
                        }
                        onBlur={(e) =>
                          setName(normalizeWrappedName(e.currentTarget.value))
                        }
                      />
                      <small id="wrapped-name-limit">
                        Up to {NAME_LIMIT} characters
                      </small>
                    </>
                  )}
                  {savedVideo && (
                    <div className="wrapped-local-video">
                      <span>A recap video is saved on this device.</span>
                      <button type="button" onClick={downloadSavedVideo}>
                        Download saved video
                      </button>
                    </div>
                  )}
                  <button type="submit" className="wrapped-play" disabled={preparingAudio}>
                    {preparingAudio ? 'Preparing soundtrack...' : `Generate ${score.year} video`}{' '}
                    <ArrowRight size={18} />
                  </button>
                </>
              )}
              {missing.length > 0 &&
                (isLocalPreview ? (
                  !score.orders && (
                    <p>Load local preview data on the dashboard to make a recap.</p>
                  )
                ) : (
                  <div className="wrapped-connect">
                    {missing
                      .filter((key) => !loggedIn[key])
                      .map((key) => (
                        <a
                          key={key}
                          href={services[key].url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Sign in to {services[key].label}
                        </a>
                      ))}
                    <button
                      type="button"
                      onClick={refresh}
                      disabled={refreshing}
                    >
                      {refreshing ? 'Checking orders...' : 'Refresh orders'}
                    </button>
                  </div>
                ))}
              <div className="wrapped-notice" role="status">
                {notice}
              </div>
            </form>
          )}
      </dialog>
    </>
  );
}
