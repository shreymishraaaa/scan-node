'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, jsonBody } from '../../lib/api';
import { routeForRole, useAuth } from '../../components/Auth';

const initialStaffLogin = { email: '', password: '' };
const initialStaffSignup = { name: '', email: '', password: '' };
const initialAttendeeLogin = { email: '', password: '', code: '' };
const initialAttendeeSignup = { name: '', email: '', password: '', code: '' };

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, refresh } = useAuth();
  const [accountType, setAccountType] = useState('volunteer');
  const [flow, setFlow] = useState('login');
  const [staffLogin, setStaffLogin] = useState(initialStaffLogin);
  const [staffSignup, setStaffSignup] = useState(initialStaffSignup);
  const [attendeeLogin, setAttendeeLogin] = useState(initialAttendeeLogin);
  const [attendeeSignup, setAttendeeSignup] = useState(initialAttendeeSignup);
  const [attendeeLoginMethod, setAttendeeLoginMethod] = useState('password');
  const [attendeeOtpSent, setAttendeeOtpSent] = useState(false);
  const [signupOtpSent, setSignupOtpSent] = useState(false);
  const [message, setMessage] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace(routeForRole(user.role));
  }, [loading, user, router]);

  function clearStatus() {
    setError('');
    setMessage('');
    setDevelopmentCode('');
  }

  async function finishLogin(path, body) {
    const data = await api(path, { method: 'POST', body: jsonBody(body) });
    await refresh();
    router.replace(routeForRole(data.user.role));
  }

  async function staffSignIn(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      await finishLogin('/auth/login', { ...staffLogin, role: accountType });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function attendeePasswordSignIn(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      await finishLogin('/attendee-auth/login', {
        email: attendeeLogin.email,
        password: attendeeLogin.password,
      });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestAttendeeOtp(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      const data = await api('/attendee-auth/request-otp', {
        method: 'POST',
        body: jsonBody({ email: attendeeLogin.email }),
      });
      setDevelopmentCode(data.developmentCode || '');
      setMessage(data.developmentCode
        ? data.message
        : `${data.message} If this email has an event pass, check the backend terminal for the code in local development.`);
      setAttendeeLogin((current) => ({ ...current, code: '' }));
      setAttendeeOtpSent(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyAttendeeOtp(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      await finishLogin('/attendee-auth/verify-otp', {
        email: attendeeLogin.email,
        code: attendeeLogin.code,
      });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestAttendeeSignup(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      const data = await api('/attendee-auth/signup', {
        method: 'POST',
        body: jsonBody({
          name: attendeeSignup.name,
          email: attendeeSignup.email,
          password: attendeeSignup.password,
        }),
      });
      setDevelopmentCode(data.developmentCode || '');
      setMessage(data.developmentCode
        ? 'Enter the verification code shown below to finish signup.'
        : `${data.message} In local development, check the backend terminal for the code.`);
      setSignupOtpSent(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyAttendeeSignup(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    try {
      await finishLogin('/attendee-auth/signup/verify', {
        email: attendeeSignup.email,
        code: attendeeSignup.code,
      });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function staffSignUp(event) {
    event.preventDefault();
    setBusy(true);
    clearStatus();
    const body = { ...staffSignup, role: accountType };
    try {
      await finishLogin('/auth/signup', body);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  const isAttendee = accountType === 'attendee';
  const selectedStaffName = accountType === 'super_admin'
    ? 'Super Admin'
    : accountType === 'admin' ? 'Admin' : 'Volunteer';

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-mist to-slate-100 p-4">
      <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl shadow-slate-300/40">
        <p className="text-center text-3xl font-bold text-brand">ScanNode</p>
        <p className="mt-1 text-center text-slate-500">Event passes and check-in</p>

        <div className="mt-7">
          <label className="label" htmlFor="account-type">Account type</label>
          <select
            id="account-type"
            className="input"
            value={accountType}
            onChange={(event) => {
              setAccountType(event.target.value);
              setAttendeeOtpSent(false);
              setSignupOtpSent(false);
              clearStatus();
            }}
          >
            <option value="super_admin">Super Admin</option>
            <option value="admin">Admin</option>
            <option value="volunteer">Volunteer</option>
            <option value="attendee">Attendee</option>
          </select>
        </div>

        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            className={`rounded-lg py-2 text-sm font-semibold ${flow === 'login' ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
            onClick={() => { setFlow('login'); setAttendeeOtpSent(false); setSignupOtpSent(false); clearStatus(); }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`rounded-lg py-2 text-sm font-semibold ${flow === 'signup' ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
            onClick={() => { setFlow('signup'); setAttendeeOtpSent(false); setSignupOtpSent(false); clearStatus(); }}
          >
            Sign up
          </button>
        </div>

        {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {message && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {developmentCode && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">Development verification code</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-[.35em] text-emerald-950">{developmentCode}</p>
          </div>
        )}

        {flow === 'login' && !isAttendee && (
          <form onSubmit={staffSignIn} className="mt-5 space-y-4">
            <div>
              <label className="label" htmlFor="staff-email">Email</label>
              <input id="staff-email" className="input" type="email" autoComplete="username" required value={staffLogin.email} onChange={(event) => setStaffLogin({ ...staffLogin, email: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="staff-password">Password</label>
              <input id="staff-password" className="input" type="password" autoComplete="current-password" required value={staffLogin.password} onChange={(event) => setStaffLogin({ ...staffLogin, password: event.target.value })} />
            </div>
            <button disabled={busy} className="button w-full">{busy ? 'Signing in…' : `Sign in as ${selectedStaffName}`}</button>
          </form>
        )}

        {flow === 'signup' && !isAttendee && accountType !== 'volunteer' && (
          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            {accountType === 'admin'
              ? 'Admin accounts are created by a Super Admin. Ask your Super Admin to add your account, then sign in here.'
              : 'The initial Super Admin account is created during setup. Super Admin accounts cannot be self-registered.'}
          </div>
        )}

        {flow === 'signup' && !isAttendee && accountType === 'volunteer' && (
          <form onSubmit={staffSignUp} className="mt-5 space-y-4">
            <p className="text-sm text-slate-600">Create a Volunteer account. Admins can also add volunteers from Volunteer management.</p>
            <div>
              <label className="label" htmlFor="staff-name">Name</label>
              <input id="staff-name" className="input" autoComplete="name" required maxLength="150" value={staffSignup.name} onChange={(event) => setStaffSignup({ ...staffSignup, name: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="staff-signup-email">Email</label>
              <input id="staff-signup-email" className="input" type="email" autoComplete="email" required maxLength="255" value={staffSignup.email} onChange={(event) => setStaffSignup({ ...staffSignup, email: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="staff-signup-password">Password (at least 12 characters)</label>
              <input id="staff-signup-password" className="input" type="password" autoComplete="new-password" required minLength="12" maxLength="200" value={staffSignup.password} onChange={(event) => setStaffSignup({ ...staffSignup, password: event.target.value })} />
            </div>
            <button disabled={busy} className="button w-full">{busy ? 'Creating account…' : `Sign up as ${selectedStaffName}`}</button>
          </form>
        )}

        {flow === 'login' && isAttendee && (
          <div className="mt-5">
            <div className="mb-4 flex justify-center">
              <button
                type="button"
                className="text-sm font-semibold text-brand underline"
                onClick={() => {
                  setAttendeeLoginMethod(attendeeLoginMethod === 'password' ? 'otp' : 'password');
                  setAttendeeOtpSent(false);
                  clearStatus();
                }}
              >
                {attendeeLoginMethod === 'password' ? 'Use an email code for an existing pass' : 'Sign in with password'}
              </button>
            </div>
            {attendeeLoginMethod === 'password' ? (
              <form onSubmit={attendeePasswordSignIn} className="space-y-4">
                <div>
                  <label className="label" htmlFor="attendee-login-email">Email</label>
                  <input id="attendee-login-email" className="input" type="email" autoComplete="username" required value={attendeeLogin.email} onChange={(event) => setAttendeeLogin({ ...attendeeLogin, email: event.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="attendee-login-password">Password</label>
                  <input id="attendee-login-password" className="input" type="password" autoComplete="current-password" required value={attendeeLogin.password} onChange={(event) => setAttendeeLogin({ ...attendeeLogin, password: event.target.value })} />
                </div>
                <button disabled={busy} className="button w-full">{busy ? 'Signing in…' : 'Sign in as Attendee'}</button>
              </form>
            ) : !attendeeOtpSent ? (
              <form onSubmit={requestAttendeeOtp} className="space-y-4">
                <div>
                  <label className="label" htmlFor="attendee-otp-email">Pass email</label>
                  <input id="attendee-otp-email" className="input" type="email" autoComplete="email" required value={attendeeLogin.email} onChange={(event) => setAttendeeLogin({ ...attendeeLogin, email: event.target.value })} />
                </div>
                <button disabled={busy} className="button w-full">{busy ? 'Sending…' : 'Send verification code'}</button>
              </form>
            ) : (
              <form onSubmit={verifyAttendeeOtp} className="space-y-4">
                <p className="text-sm text-slate-600">
                  Enter the latest code sent to <strong>{attendeeLogin.email}</strong>. Codes expire after 10 minutes; requesting a new code replaces the previous one.
                </p>
                <div>
                  <label className="label" htmlFor="attendee-otp-code">6-digit code</label>
                  <input id="attendee-otp-code" className="input text-center text-2xl tracking-[.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength="6" required value={attendeeLogin.code} onChange={(event) => setAttendeeLogin({ ...attendeeLogin, code: event.target.value.replace(/\D/g, '') })} />
                </div>
                <button disabled={busy} className="button w-full">{busy ? 'Verifying…' : 'View my pass'}</button>
                <button type="button" className="button-secondary w-full" disabled={busy} onClick={requestAttendeeOtp}>
                  {busy ? 'Sending…' : 'Send a new code'}
                </button>
                <button type="button" className="button-secondary w-full" onClick={() => { setAttendeeOtpSent(false); clearStatus(); }}>Use another email</button>
              </form>
            )}
          </div>
        )}

        {flow === 'signup' && isAttendee && (
          <div className="mt-5">
            <p className="mb-4 text-sm text-slate-600">
              Verify your email to create an Attendee account. Event passes are available when an organizer has added that email to an event.
            </p>
            {!signupOtpSent ? (
              <form onSubmit={requestAttendeeSignup} className="space-y-4">
                <div>
                  <label className="label" htmlFor="attendee-name">Name</label>
                  <input id="attendee-name" className="input" autoComplete="name" required maxLength="150" value={attendeeSignup.name} onChange={(event) => setAttendeeSignup({ ...attendeeSignup, name: event.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="attendee-signup-email">Email</label>
                  <input id="attendee-signup-email" className="input" type="email" autoComplete="email" required maxLength="255" value={attendeeSignup.email} onChange={(event) => setAttendeeSignup({ ...attendeeSignup, email: event.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="attendee-signup-password">Password (at least 12 characters)</label>
                  <input id="attendee-signup-password" className="input" type="password" autoComplete="new-password" required minLength="12" maxLength="200" value={attendeeSignup.password} onChange={(event) => setAttendeeSignup({ ...attendeeSignup, password: event.target.value })} />
                </div>
                <button disabled={busy} className="button w-full">{busy ? 'Sending code…' : 'Verify email and sign up'}</button>
              </form>
            ) : (
              <form onSubmit={verifyAttendeeSignup} className="space-y-4">
                <div>
                  <label className="label" htmlFor="attendee-signup-code">6-digit verification code</label>
                  <input id="attendee-signup-code" className="input text-center text-2xl tracking-[.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength="6" required value={attendeeSignup.code} onChange={(event) => setAttendeeSignup({ ...attendeeSignup, code: event.target.value.replace(/\D/g, '') })} />
                </div>
                <button disabled={busy} className="button w-full">{busy ? 'Verifying…' : 'Finish signup'}</button>
                <button type="button" className="button-secondary w-full" onClick={() => { setSignupOtpSent(false); clearStatus(); }}>Use another email</button>
              </form>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
