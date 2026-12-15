import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase, isConfigured } from '../lib/supabase'


const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (userId) => {
    if (!userId) return setProfile(null)
    const { data, error } = await supabase
      .from('profiles').select('id, full_name, role, organisation_id').eq('id', userId).single()
    setProfile(error ? null : data)
  }, [])

  useEffect(() => {
    if (!isConfigured) { setLoading(false); return }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user?.id)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      // defer to avoid deadlocks inside the auth callback
      setTimeout(() => loadProfile(s?.user?.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const value = {
    session, profile, loading,
    signIn: async (login, password) => {
  const value = String(login).trim()

  // Normal email login
  if (value.includes('@')) {
    return supabase.auth.signInWithPassword({
      email: value,
      password
    })
  }

  // Student username login
  const { data, error } = await supabase.functions.invoke(
    'username-login',
    {
      body: {
        username: value,
        password
      }
    }
  )

  if (error || data?.error) {
    return {
      data: null,
      error: new Error('Invalid username or password.')
    }
  }

  return supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token
  })
},
   signUp: (email, password, fullName) =>
  supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: 'https://iamsoft001.github.io/soft-exams/',
      data: { full_name: fullName }
    }
  }),

signUpSchool: (v) =>
  supabase.auth.signUp({
    email: v.email,
    password: v.password,
    options: {
      emailRedirectTo: 'https://iamsoft001.github.io/soft-exams/',
      data: {
        full_name: v.fullName,
        school_name: v.schoolName,
        school_address: v.address,
        school_phone: v.phone
      }
    }
  }),
    signOut: () => supabase.auth.signOut(),
    resetPassword: (email) =>
      supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/soft-exams/login' })
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const homeFor = (role) => ({
  super_admin: '/admin', school_admin: '/school', teacher: '/teacher', student: '/dashboard'
}[role] || '/dashboard')
