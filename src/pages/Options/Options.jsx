import React, { useEffect, useState, useCallback } from 'react';
import './Options.css';
import Welcome from './components/Welcome';
import DashboardView from './components/DashboardView';
import useZomatoScrapper from '../../hooks/useZomatoScrapper';
import useSwiggyScrapper from '../../hooks/useSwiggyScrapper';
import { readOrderExport } from '../../helpers/orderExport';
import LocalJsonPreview from './components/LocalJsonPreview';

const ZOMATO_CHECK = 'https://www.zomato.com/webroutes/user/orders';
const SWIGGY_CHECK = 'https://www.swiggy.com/dapi/order/all?order_id=';
const IS_LOCAL_PREVIEW =
  process.env.NODE_ENV !== 'production' &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);
const HAS_LOCAL_JSON_PREVIEW = process.env.NODE_ENV !== 'production';

async function checkZomatoLogin() {
  try {
    const res = await fetch(ZOMATO_CHECK, { credentials: 'include' });
    const data = await res.json();
    const pages = data?.sections?.SECTION_USER_ORDER_HISTORY?.totalPages;
    if (pages) {
      chrome.storage.local.set({ zomatePages: pages });
      return { loggedIn: true, pages };
    }
  } catch (_) {}
  return { loggedIn: false };
}

async function checkSwiggyLogin() {
  try {
    const res = await fetch(SWIGGY_CHECK, { credentials: 'include' });
    const data = await res.json();
    return { loggedIn: data?.statusCode === 0 };
  } catch (_) {
    return { loggedIn: false };
  }
}

const Options = () => {
  const [step, setStep] = useState('welcome'); // welcome | dashboard
  const [checking, setChecking] = useState(true);
  const [zomatoLoggedIn, setZomatoLoggedIn] = useState(false);
  const [swiggyLoggedIn, setSwiggyLoggedIn] = useState(false);
  const [fetching, setFetching] = useState(false);

  const {
    zomatoYearSummary,
    getZomatoYearSummary,
    zomatoLoading,
  } = useZomatoScrapper();

  const {
    yearSummarySwiggy,
    getYearSummarySwiggy,
    swiggyLoading,
  } = useSwiggyScrapper();

  const [zomatoOrders, setZomatoOrders] = useState(null);
  const [swiggyOrders, setSwiggyOrders] = useState(null);
  const [importError, setImportError] = useState(null);

  const recheck = useCallback(async () => {
    if (IS_LOCAL_PREVIEW) {
      setChecking(false);
      return;
    }
    setChecking(true);
    const [z, s] = await Promise.all([checkZomatoLogin(), checkSwiggyLogin()]);
    setZomatoLoggedIn(z.loggedIn);
    setSwiggyLoggedIn(s.loggedIn);
    setChecking(false);
  }, []);

  useEffect(() => {
    if (IS_LOCAL_PREVIEW) {
      setChecking(false);
      return undefined;
    }
    recheck();
    chrome.storage?.local.get(['zomato', 'swiggy'], (res) => {
      if (res.zomato) setZomatoOrders(res.zomato);
      if (res.swiggy) setSwiggyOrders(res.swiggy);
    });
    return undefined;
  }, [recheck]);

  // Re-check login state whenever the tab becomes active again. Users typically
  // pop over to zomato.com / swiggy.com to log in, then come back here - we
  // want their connection status to update without making them hit "Check
  // again" manually. Only fires when we're still on the welcome screen.
  useEffect(() => {
    if (IS_LOCAL_PREVIEW) return undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && step === 'welcome') {
        recheck();
      }
    };
    const onFocus = () => {
      if (step === 'welcome') recheck();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [recheck, step]);

  useEffect(() => {
    if (zomatoYearSummary?.length) {
      chrome.storage.local.set({ zomato: zomatoYearSummary });
      setZomatoOrders(zomatoYearSummary);
    }
  }, [zomatoYearSummary]);

  useEffect(() => {
    if (yearSummarySwiggy?.length) {
      chrome.storage.local.set({ swiggy: yearSummarySwiggy });
      setSwiggyOrders(yearSummarySwiggy);
    }
  }, [yearSummarySwiggy]);

  const [fetchError, setFetchError] = useState(null);
  const onImportOrdersFile = HAS_LOCAL_JSON_PREVIEW
    ? async (file) => {
        try {
          const data = await readOrderExport(file);
          setImportError(null);
          setZomatoOrders(data.zomatoOrders);
          setSwiggyOrders(data.swiggyOrders);
          setZomatoLoggedIn(data.zomatoOrders.length > 0);
          setSwiggyLoggedIn(data.swiggyOrders.length > 0);
          setChecking(false);
          setStep('dashboard');
        } catch (error) {
          setImportError(
            error?.message || 'Could not read that local preview file.'
          );
        }
      }
    : null;

  const onSeeStory = async () => {
    setFetching(true);
    setFetchError(null);
    const tasks = [];
    if (zomatoLoggedIn && !zomatoOrders?.length) {
      tasks.push(
        getZomatoYearSummary().catch((e) => {
          console.error('Zomato fetch failed', e);
          return null;
        })
      );
    }
    if (swiggyLoggedIn && !swiggyOrders?.length) {
      tasks.push(
        getYearSummarySwiggy().catch((e) => {
          console.error('Swiggy fetch failed', e);
          return null;
        })
      );
    }
    try {
      await Promise.all(tasks);
    } catch (e) {
      setFetchError(e?.message || 'Something went wrong while fetching orders.');
    } finally {
      setFetching(false);
      setStep('dashboard');
    }
  };

  const refreshWrappedProvider = async (key) => {
    const isZomato = key === 'z';
    const status = await (isZomato ? checkZomatoLogin() : checkSwiggyLogin());
    (isZomato ? setZomatoLoggedIn : setSwiggyLoggedIn)(status.loggedIn);
    if (!status.loggedIn) return false;
    const orders = await (isZomato ? getZomatoYearSummary() : getYearSummarySwiggy());
    if (orders.length) (isZomato ? setZomatoOrders : setSwiggyOrders)(orders);
    return true;
  };

  const resetAll = () => {
    if (!IS_LOCAL_PREVIEW && typeof chrome !== 'undefined') {
      chrome.storage?.local?.remove(['zomato', 'swiggy', 'zomatePages']);
      chrome.storage?.sync?.clear();
    }
    setZomatoOrders(null);
    setSwiggyOrders(null);
    setStep('welcome');
    recheck();
  };

  if (step === 'dashboard') {
    return (
      <DashboardView
        zomatoOrders={zomatoOrders}
        swiggyOrders={swiggyOrders}
        zomatoLoggedIn={zomatoLoggedIn}
        swiggyLoggedIn={swiggyLoggedIn}
        onReset={resetAll}
        onRefreshWrapped={refreshWrappedProvider}
        isLocalPreview={IS_LOCAL_PREVIEW}
        localJsonPreview={
          IS_LOCAL_PREVIEW ? (
            <LocalJsonPreview
              error={importError}
              onImportFile={onImportOrdersFile}
            />
          ) : null
        }
      />
    );
  }

  return (
    <Welcome
      checking={checking}
      zomatoLoggedIn={zomatoLoggedIn}
      swiggyLoggedIn={swiggyLoggedIn}
      hasZomatoData={!!zomatoOrders?.length}
      hasSwiggyData={!!swiggyOrders?.length}
      fetching={fetching || zomatoLoading || swiggyLoading}
      onRecheck={recheck}
      onSeeStory={onSeeStory}
      hasOrderData={!!(zomatoOrders?.length || swiggyOrders?.length)}
      localJsonPreview={
        IS_LOCAL_PREVIEW ? (
          <LocalJsonPreview
            error={importError}
            onImportFile={onImportOrdersFile}
          />
        ) : null
      }
    />
  );
};

export default Options;
