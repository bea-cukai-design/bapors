/**
 * ============================================================================
 * js/api.js — Klien REST API Bebas CORS, Deduplikasi In-Flight & Cache SWR
 * ============================================================================
 */
(function (global) {
  const TOKEN_KEY = 'bapors_token_v1';
  const USER_KEY = 'bapors_user_v1';
  const BOOT_CACHE_KEY = 'bapors_boot_swr_v1';

  const _inflight = {};
  let _writeEpoch = 0;

  function getGasUrl() {
    return (global.BAPORS_CONFIG && global.BAPORS_CONFIG.GAS_URL) || '';
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user || {}));
  }

  function getSavedUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(BOOT_CACHE_KEY);
  }

  function readBootCache() {
    try {
      const raw = localStorage.getItem(BOOT_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.data ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeBootCache(data) {
    try {
      localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        data: data
      }));
    } catch (e) {
      // Abaikan jika storage penuh
    }
  }

  async function rawPost(action, data, withToken) {
    const url = getGasUrl();
    if (!url || url.indexOf('GANTI_DENGAN_ID_DEPLOY_ANDA') > -1) {
      throw new Error('GAS_URL di js/config.js belum diisi dengan URL Web App (/exec).');
    }

    const body = { action: action, data: data || {} };
    if (withToken !== false) {
      body.token = getToken();
    }

    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });

    if (!res.ok) throw new Error('HTTP Error ' + res.status);
    const json = await res.json();

    // Jika backend mengantrekan email notifikasi, picu drain async di latar belakang
    if (json && json.nq > 0 && action !== 'notif.drain') {
      setTimeout(function () {
        rawPost('notif.drain', {}, true).catch(function () {});
      }, 150);
    }

    if (!json.success) {
      const err = new Error(json.message || 'Permintaan gagal diproses.');
      err.code = json.code || 400;
      throw err;
    }
    return json;
  }

  async function callApi(action, data, opts) {
    const options = opts || {};
    const isRead = /^(boot\.|ping|get|list)/i.test(action);

    if (!isRead) {
      _writeEpoch++;
      return rawPost(action, data, options.withToken);
    }

    const key = _writeEpoch + '|' + action + '|' + JSON.stringify(data || {});
    if (_inflight[key]) return _inflight[key];

    const p = rawPost(action, data, options.withToken);
    _inflight[key] = p;
    p.then(
      function () { delete _inflight[key]; },
      function () { delete _inflight[key]; }
    );
    return p;
  }

  global.BaporsAPI = {
    getToken: getToken,
    setSession: setSession,
    getSavedUser: getSavedUser,
    clearSession: clearSession,
    readBootCache: readBootCache,
    writeBootCache: writeBootCache,
    call: callApi
  };
})(window);