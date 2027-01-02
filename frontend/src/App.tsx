
import { useState } from 'react'
import './App.css'

type Language = 'en' | 'fil'
type AccountMode = 'login' | 'register' | 'verify'
type VerificationMethod = 'email' | 'sms'

type BusinessForm = {
  businessName: string
  businessActivity: string
  businessType: string
  businessSize: string
  businessLocation: string
}

type FieldName = keyof BusinessForm

type SpeechResult = {
  transcript: string
}

type SpeechRecognitionEvent = {
  results: ArrayLike<ArrayLike<SpeechResult>>
}

type SpeechRecognitionInstance = {
  lang: string
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionInstance
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance
}

type RegistrationResult = {
  identityId: string
  ownershipId: string
  verificationStatus: string
  ownershipStatus: string
  registrationLanguage: Language
}
type OwnerBusiness = {
  id: string
  ownership_id?: string
  identity_id: string
  status: string
  ownership_status?: string
  claim_method: string
  created_at: string
  ownership_created_at?: string
  verified_at: string | null
  display_name: string
  entity_type: string
  verification_status: string
  visibility: string
  occupation: string | null
  service_area: string | null
  business_name: string | null
  business_activity: string | null
  business_type: string | null
  business_size: string | null
  business_location: string | null
  registration_language: string | null
}

type OwnerDashboardResponse = {
  success?: boolean
  count?: number
  data?: OwnerBusiness[]
  error?: string
}

type ReviewerClaim = {
  ownership_id: string
  identity_id: string
  status: string
  claim_method: string
  created_at: string
  display_name: string
  entity_type: string
  verification_status: string
  visibility: string
  occupation: string | null
  service_area: string | null
  business_name: string | null
  business_activity: string | null
  business_type: string | null
  business_size: string | null
  business_location: string | null
  registration_language: string | null
}

type ReviewerQueueResponse = {
  success?: boolean
  count?: number
  data?: ReviewerClaim[]
  error?: string
}

type ApiResponse = {
  success?: boolean
  accountCreated?: boolean
  token?: string
  account?: {
    id?: string
    email?: string | null
    phone?: string | null
  }
  verification?: {
    channel?: VerificationMethod
    expiresAt?: string
  }
  data?: RegistrationResult
  error?: string
  message?: string
}

const translations = {
  en: {
    tagline: 'A more inclusive economy starts with being seen.',
    title: 'Make your business visible.',
    subtitle: 'Create your business identity and take your first step toward new opportunities.',
    language: 'Language',
    step: 'BUSINESS REGISTRATION',
    section: 'Tell us about your business',
    sectionHelp: 'You can type your answers or use your voice.',
    name: 'Business name',
    namePlaceholder: 'Enter your business name',
    activity: 'What does your business do?',
    activityPlaceholder: 'Example: Sari-sari store, farming, tailoring...',
    type: 'Business type',
    typePlaceholder: 'Select business type',
    types: ['Sole proprietorship', 'Partnership', 'Corporation', 'Cooperative', 'Other / Not registered yet'],
    size: 'Business size',
    sizePlaceholder: 'Select business size',
    sizes: ['Micro', 'Small', 'Medium'],
    location: 'Business location',
    locationPlaceholder: 'Barangay, city or municipality, province',
    voiceTitle: 'Prefer speaking?',
    voiceHelp: 'Select a field and use the voice button to fill it with your speech.',
    voiceButton: 'Start voice input',
    listening: 'Listening...',
    voiceUnsupported: 'Voice input is not supported in this browser. You can type your answers instead.',
    voiceError: 'Voice input could not start. Please try again or type your answer.',
    stop: 'Stop listening',
    privacy: 'Your information belongs to you.',
    privacyHelp: 'Your business profile starts as private. You can review your information before submitting it.',
    review: 'Review my information',
    required: 'Please complete all required fields.',
    reviewTitle: 'Review your business details',
    reviewHelp: 'Please check that everything is correct before continuing.',
    back: 'Back to editing',
    next: 'Next step: secure submission',
    reviewNotice: 'Your details have not been submitted. Sign in with an existing verified account to submit your registration.',
    selfDeclared: 'Self-declared information',
    pending: 'Ownership review required',
    loginTitle: 'Secure account sign-in',
    loginHelp: 'Use an existing verified InclusiveID account to submit this business registration.',
    identifier: 'Email address or verified phone number',
    identifierPlaceholder: 'Email or +639XXXXXXXXX',
    password: 'Password',
    passwordPlaceholder: 'Enter your password',
    loginSubmit: 'Sign in and submit registration',
    retrySubmit: 'Retry business submission',
    signingIn: 'Signing in and submitting...',
    loginRequired: 'Please enter your account identifier and password.',
    logout: 'Sign out',
    successTitle: 'Registration submitted',
    successHelp: 'Your business identity has been created and is awaiting ownership review.',
    identityId: 'Business identity ID',
    ownershipId: 'Ownership review ID',
    verificationStatus: 'Information status',
    ownershipStatus: 'Ownership status',
    privateNotice: 'Your business profile starts private. Submission does not mean that your identity or ownership has been independently verified.',
    loginNote: 'Do not have an account yet? Account creation and contact verification must be completed separately.',
    footer: 'Building trust. Creating opportunity. Leaving no one behind.'
  },
  fil: {
    tagline: 'Nagsisimula ang inklusibong ekonomiya sa pagkilala sa bawat isa.',
    title: 'Ipakilala ang iyong negosyo.',
    subtitle: 'Gumawa ng pagkakakilanlan ng iyong negosyo at simulan ang pag-abot sa mga bagong oportunidad.',
    language: 'Wika',
    step: 'PAGPAPAREHISTRO NG NEGOSYO',
    section: 'Ikuwento ang iyong negosyo',
    sectionHelp: 'Maaari kang mag-type o gumamit ng iyong boses.',
    name: 'Pangalan ng negosyo',
    namePlaceholder: 'Ilagay ang pangalan ng negosyo',
    activity: 'Ano ang ginagawa ng iyong negosyo?',
    activityPlaceholder: 'Halimbawa: Sari-sari store, pagsasaka, pananahi...',
    type: 'Uri ng negosyo',
    typePlaceholder: 'Pumili ng uri ng negosyo',
    types: ['Sole proprietorship', 'Partnership', 'Corporation', 'Kooperatiba', 'Iba pa / Hindi pa rehistrado'],
    size: 'Laki ng negosyo',
    sizePlaceholder: 'Pumili ng laki ng negosyo',
    sizes: ['Micro', 'Small', 'Medium'],
    location: 'Lokasyon ng negosyo',
    locationPlaceholder: 'Barangay, lungsod o munisipalidad, lalawigan',
    voiceTitle: 'Mas gusto mong magsalita?',
    voiceHelp: 'Pumili ng field at gamitin ang voice button upang ilagay ang iyong sinabi.',
    voiceButton: 'Simulan ang voice input',
    listening: 'Nakikinig...',
    voiceUnsupported: 'Hindi suportado ng browser na ito ang voice input. Maaari kang mag-type.',
    voiceError: 'Hindi masimulan ang voice input. Subukan muli o mag-type.',
    stop: 'Itigil ang pakikinig',
    privacy: 'Sa iyo ang iyong impormasyon.',
    privacyHelp: 'Pribado muna ang iyong business profile. Maaari mong suriin ang lahat bago isumite.',
    review: 'Suriin ang aking impormasyon',
    required: 'Pakikumpleto ang lahat ng kinakailangang field.',
    reviewTitle: 'Suriin ang detalye ng iyong negosyo',
    reviewHelp: 'Tiyaking tama ang lahat bago magpatuloy.',
    back: 'Bumalik sa pag-edit',
    next: 'Susunod: ligtas na pagsusumite',
    reviewNotice: 'Hindi pa naisusumite ang iyong impormasyon. Mag-sign in gamit ang isang beripikadong account upang isumite ang iyong rehistrasyon.',
    selfDeclared: 'Impormasyong sariling idineklara',
    pending: 'Kailangan ng pagsusuri sa pagmamay-ari',
    loginTitle: 'Ligtas na pag-sign in',
    loginHelp: 'Gumamit ng umiiral at beripikadong InclusiveID account upang isumite ang rehistrasyon ng negosyo.',
    identifier: 'Email o beripikadong numero ng telepono',
    identifierPlaceholder: 'Email o +639XXXXXXXXX',
    password: 'Password',
    passwordPlaceholder: 'Ilagay ang iyong password',
    loginSubmit: 'Mag-sign in at isumite',
    retrySubmit: 'Subukang isumite muli',
    signingIn: 'Nagla-login at nagsusumite...',
    loginRequired: 'Ilagay ang iyong account identifier at password.',
    logout: 'Mag-sign out',
    successTitle: 'Naipasa ang rehistrasyon',
    successHelp: 'Nagawa na ang business identity at naghihintay ng pagsusuri sa pagmamay-ari.',
    identityId: 'Business identity ID',
    ownershipId: 'Ownership review ID',
    verificationStatus: 'Katayuan ng impormasyon',
    ownershipStatus: 'Katayuan ng pagmamay-ari',
    privateNotice: 'Pribado muna ang iyong business profile. Hindi nangangahulugan ang pagsusumite na beripikado na ang iyong identity o pagmamay-ari.',
    loginNote: 'Wala ka pang account? Kailangang kumpletuhin nang hiwalay ang paggawa ng account at contact verification.',
    footer: 'Pagbuo ng tiwala. Paglikha ng oportunidad. Walang maiiwan.'
  }
}

const emptyForm: BusinessForm = {
  businessName: '',
  businessActivity: '',
  businessType: '',
  businessSize: '',
  businessLocation: ''
}

async function readApiResponse(response: Response): Promise<ApiResponse> {
  return response.json().catch(() => ({} as ApiResponse))
}

function App() {
  const [language, setLanguage] = useState<Language>('en')
  const [form, setForm] = useState<BusinessForm>(emptyForm)
  const [activeField, setActiveField] = useState<FieldName>('businessName')
  const [reviewing, setReviewing] = useState(false)
  const [returningOwnerLogin, setReturningOwnerLogin] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceMessage, setVoiceMessage] = useState('')
  const [error, setError] = useState('')
  const [recognition, setRecognition] = useState<SpeechRecognitionInstance | null>(null)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState('')
  const [accountEmail, setAccountEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [registrationResult, setRegistrationResult] = useState<RegistrationResult | null>(null)
  const [dashboardOpen, setDashboardOpen] = useState(false)
  const [ownerBusinesses, setOwnerBusinesses] = useState<OwnerBusiness[]>([])
  const [dashboardLoading, setDashboardLoading] = useState(false)
  const [reviewerDashboardOpen, setReviewerDashboardOpen] = useState(false)
  const [reviewerClaims, setReviewerClaims] = useState<ReviewerClaim[]>([])
  const [reviewerLoading, setReviewerLoading] = useState(false)
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({})
  const [reviewActionLoading, setReviewActionLoading] = useState<string | null>(null)


  const [accountMode, setAccountMode] = useState<AccountMode>('login')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [verificationMethod, setVerificationMethod] = useState<VerificationMethod>('email')
  const [pendingAccountId, setPendingAccountId] = useState('')
  const [pendingVerificationChannel, setPendingVerificationChannel] = useState<VerificationMethod>('email')
  const [verificationOtp, setVerificationOtp] = useState('')
  const [authNotice, setAuthNotice] = useState('')

  const t = translations[language]

  function updateField(field: FieldName, value: string) {
    setForm(previous => ({ ...previous, [field]: value }))
    setError('')
  }

  function startVoiceInput() {
    const speechWindow = window as SpeechWindow
    const SpeechRecognitionAPI =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition

    if (!SpeechRecognitionAPI) {
      setVoiceMessage(t.voiceUnsupported)
      return
    }

    try {
      const instance = new SpeechRecognitionAPI()
      instance.lang = language === 'fil' ? 'fil-PH' : 'en-PH'
      instance.interimResults = false

      instance.onresult = event => {
        const transcript = Array.from(event.results)
          .map(result => result[0].transcript)
          .join(' ')

        setForm(previous => ({
          ...previous,
          [activeField]: previous[activeField]
            ? previous[activeField] + ' ' + transcript
            : transcript
        }))
        setVoiceMessage('')
      }

      instance.onerror = () => {
        setListening(false)
        setVoiceMessage(t.voiceError)
      }

      instance.onend = () => {
        setListening(false)
        setRecognition(null)
      }

      setRecognition(instance)
      setListening(true)
      setVoiceMessage('')
      instance.start()
    } catch {
      setListening(false)
      setVoiceMessage(t.voiceError)
    }
  }

  function stopVoiceInput() {
    recognition?.stop()
    setListening(false)
  }

  function handleReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const complete = Object.values(form).every(value => value.trim().length > 0)

    if (!complete) {
      setError(t.required)
      return
    }

    setReviewing(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleCreateAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setAuthNotice('')

    const email = signupEmail.trim().toLowerCase()
    const phone = signupPhone.trim()

    if (verificationMethod === 'email' && !email) {
      setError('Enter an email address for email verification.')
      return
    }

    if (verificationMethod === 'sms' && !phone) {
      setError('Enter a phone number for SMS verification.')
      return
    }

    if (signupPassword.length < 12) {
      setError('Your password must contain at least 12 characters.')
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email || null,
          phone: phone || null,
          password: signupPassword,
          verificationMethod
        })
      })

      const data = await readApiResponse(response)

      if (data.account?.id && data.verification?.channel) {
        setPendingAccountId(data.account.id)
        setPendingVerificationChannel(data.verification.channel)
        setIdentifier(data.verification.channel === 'email' ? email : phone)
        setAccountMode('verify')
      }

      if (!response.ok) {
        setError(data.error || 'Account creation or verification delivery failed.')
        return
      }

      setAuthNotice(
        'Account created. Complete contact verification before signing in. In local development, check the API terminal for the verification instructions.'
      )
    } catch {
      setError('Unable to reach the server. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerifySms(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setAuthNotice('')

    if (!pendingAccountId || !/^\d{6}$/.test(verificationOtp)) {
      setError('Enter the six-digit verification code.')
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch('/api/auth/verify-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: pendingAccountId,
          otp: verificationOtp
        })
      })

      const data = await readApiResponse(response)

      if (!response.ok) {
        setError(data.error || 'Contact verification failed. Please try again.')
        return
      }

      setAccountMode('login')
      setVerificationOtp('')
      setSignupPassword('')
      setAuthNotice('Your phone number has been verified. You can now sign in.')
    } catch {
      setError('Unable to reach the server. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function returnToLogin() {
    setAccountMode('login')
    setError('')
    setAuthNotice('')
    setSignupPassword('')
    setVerificationOtp('')
  }

  async function handleLoginAndSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!token && (!identifier.trim() || !password)) {
      setError(t.loginRequired)
      return
    }

    setSubmitting(true)

    try {
      let activeToken = token

      if (!activeToken) {
        const loginResponse = await fetch('/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            identifier: identifier.trim(),
            password
          })
        })

        const loginData = await readApiResponse(loginResponse)

        if (!loginResponse.ok || !loginData.token) {
          throw new Error(
            loginData.error || loginData.message || 'Sign-in failed. Check your credentials and contact verification.'
          )
        }

        activeToken = loginData.token
        setToken(activeToken)
        setAccountEmail(loginData.account?.email || identifier.trim())
        setPassword('')
      }

      const registrationResponse = await fetch('/api/msme/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`
        },
        body: JSON.stringify({
          ...form,
          registrationLanguage: language
        })
      })

      const registrationData = await readApiResponse(registrationResponse)

      if (!registrationResponse.ok || !registrationData.data) {
        throw new Error(
          registrationData.error ||
          registrationData.message ||
          'Business registration could not be submitted.'
        )
      }

      setRegistrationResult(registrationData.data)
      setError('')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReturningOwnerLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!identifier.trim() || !password) {
      setError(t.loginRequired)
      return
    }

    setSubmitting(true)

    try {
      const loginResponse = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password
        })
      })

      const loginData = await readApiResponse(loginResponse)

      if (!loginResponse.ok || !loginData.token) {
        throw new Error(
          loginData.error ||
          loginData.message ||
          'Sign-in failed. Check your credentials and contact verification.'
        )
      }

      const activeToken = loginData.token
      setToken(activeToken)
      setAccountEmail(loginData.account?.email || identifier.trim())
      setPassword('')
      setReviewerDashboardOpen(false)
      setReviewerClaims([])
      setReviewerLoading(false)
      setReviewReasons({})
      setReviewActionLoading(null)
      setReturningOwnerLogin(false)

      await loadOwnerDashboard(activeToken)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function loadOwnerDashboard(accessToken = token) {
    if (!accessToken) {
      setError('Please sign in before opening your dashboard.')
      return
    }

    setDashboardLoading(true)
    setError('')

    try {
      const response = await fetch('/api/ownership/mine', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      })

      const data: OwnerDashboardResponse = await response
        .json()
        .catch(() => ({} as OwnerDashboardResponse))

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || 'Unable to load your business dashboard.'
        )
      }

      setOwnerBusinesses(data.data || [])
      setDashboardOpen(true)
      setRegistrationResult(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your business dashboard.'
      )
    } finally {
      setDashboardLoading(false)
    }
  }
  async function loadReviewerQueue(accessToken = token) {
    if (!accessToken) {
      setError('Please sign in before opening the reviewer dashboard.')
      return
    }

    setReviewerLoading(true)
    setError('')

    try {
      const response = await fetch('/api/ownership/review-queue', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      })

      const data: ReviewerQueueResponse = await response
        .json()
        .catch(() => ({} as ReviewerQueueResponse))

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Unable to load the reviewer queue.')
      }

      setReviewerClaims(data.data || [])
      setReviewerDashboardOpen(true)
      setDashboardOpen(false)
      setRegistrationResult(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load the reviewer queue.'
      )
    } finally {
      setReviewerLoading(false)
    }
  }

  async function submitOwnershipDecision(
    ownershipId: string,
    decision: 'approve' | 'reject'
  ) {
    const reason = (reviewReasons[ownershipId] || '').trim()

    if (!reason) {
      setError('Please provide a review reason before submitting a decision.')
      return
    }

    if (!token) {
      setError('Your session is missing. Please sign in again.')
      return
    }

    setReviewActionLoading(ownershipId)
    setError('')

    try {
      const response = await fetch(`/api/ownership/${ownershipId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ decision, reason })
      })

      const data: ApiResponse = await response
        .json()
        .catch(() => ({} as ApiResponse))

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Unable to submit the review decision.')
      }

      setReviewReasons(previous => {
        const updated = { ...previous }
        delete updated[ownershipId]
        return updated
      })

      await loadReviewerQueue(token)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit the review decision.'
      )
    } finally {
      setReviewActionLoading(null)
    }
  }

  async function handleLogout() {
    setError('')

    try {
      if (token) {
        const response = await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`
          }
        })

        if (!response.ok) {
          setError('The server could not confirm logout. Your local session has still been cleared.')
        }
      }
    } catch {
      setError('The server could not be reached to confirm logout. Your local session has still been cleared.')
    } finally {
      setToken('')
      setAccountEmail('')
      setIdentifier('')
      setPassword('')
      setDashboardOpen(false)
      setOwnerBusinesses([])
      setDashboardLoading(false)
      setReviewerDashboardOpen(false)
      setReviewerClaims([])
      setReviewerLoading(false)
      setReviewReasons({})
      setReviewActionLoading(null)
      setReturningOwnerLogin(false)
      setReviewing(false)
      setRegistrationResult(null)
      setAccountMode('login')
      setAuthNotice('')
      setError('')
      setSubmitting(false)
    }
  }

  function handleEditAfterFailure() {
    setReviewing(false)
    setError('')
  }

  const fieldLabels: Record<FieldName, string> = {
    businessName: t.name,
    businessActivity: t.activity,
    businessType: t.type,
    businessSize: t.size,
    businessLocation: t.location
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Inclusive Business Identity home">
          <span className="brand-symbol">i</span>
          <span>Inclusive<span className="brand-light">ID</span></span>
        </a>

        <div className="language-control">
          <span>{t.language}</span>
          <button
            className={language === 'en' ? 'language active' : 'language'}
            onClick={() => setLanguage('en')}
            type="button"
          >
            English
          </button>
          <button
            className={language === 'fil' ? 'language active' : 'language'}
            onClick={() => setLanguage('fil')}
            type="button"
          >
            Filipino
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-content">
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              {t.step}
            </div>

            <h1>{t.title}</h1>
            <p>{t.subtitle}</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setReturningOwnerLogin(true)
                setReviewing(true)
                setDashboardOpen(false)
                setRegistrationResult(null)
                setAccountMode('login')
                setError('')
                setAuthNotice('')
              }}
            >
              Returning owner? Sign in
            </button>
          </div>

          <div className="hero-decoration" aria-hidden="true">
            <div className="decoration-circle circle-one" />
            <div className="decoration-circle circle-two" />
            <div className="decoration-card">
              <span className="decoration-icon">âœ¦</span>
              <span>Every business matters.</span>
            </div>
          </div>
        </section>

        <section className="registration-layout">
          <div className="form-card">
            {returningOwnerLogin ? (
              <div className="review-screen">
                <div className="card-heading">
                  <div>
                    <span className="section-number">Returning owner</span>
                    <h2>Welcome back</h2>
                    <p>Sign in to access the business records linked to your account.</p>
                  </div>
                </div>

                <form onSubmit={handleReturningOwnerLogin}>
                  <div className="field-group">
                    <label htmlFor="returning-identifier">Email address or mobile number</label>
                    <input
                      id="returning-identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={event => setIdentifier(event.target.value)}
                      placeholder={t.identifierPlaceholder}
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="returning-password">Password</label>
                    <input
                      id="returning-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={event => setPassword(event.target.value)}
                      placeholder={t.passwordPlaceholder}
                      required
                    />
                  </div>

                  {error && <p className="error-message" role="alert">{error}</p>}

                  <button className="primary-button" type="submit" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Sign in to my dashboard'}
                  </button>
                </form>

                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setReturningOwnerLogin(false)
                    setReviewing(false)
                    setError('')
                  }}
                >
                  Back to registration
                </button>
              </div>
            ) : !reviewing ? (
              <>
                <div className="card-heading">
                  <div>
                    <span className="section-number">01 / 02</span>
                    <h2>{t.section}</h2>
                    <p>{t.sectionHelp}</p>
                  </div>
                  <div className="progress-indicator">
                    <span className="progress-active" />
                    <span />
                  </div>
                </div>

                <form onSubmit={handleReview}>
                  <div className="field-group">
                    <label htmlFor="businessName">{t.name} <span>*</span></label>
                    <input
                      id="businessName"
                      value={form.businessName}
                      onFocus={() => setActiveField('businessName')}
                      onChange={event => updateField('businessName', event.target.value)}
                      placeholder={t.namePlaceholder}
                      maxLength={200}
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="businessActivity">{t.activity} <span>*</span></label>
                    <textarea
                      id="businessActivity"
                      value={form.businessActivity}
                      onFocus={() => setActiveField('businessActivity')}
                      onChange={event => updateField('businessActivity', event.target.value)}
                      placeholder={t.activityPlaceholder}
                      maxLength={500}
                      rows={3}
                      required
                    />
                  </div>

                  <div className="field-row">
                    <div className="field-group">
                      <label htmlFor="businessType">{t.type} <span>*</span></label>
                      <select
                        id="businessType"
                        value={form.businessType}
                        onFocus={() => setActiveField('businessType')}
                        onChange={event => updateField('businessType', event.target.value)}
                        required
                      >
                        <option value="">{t.typePlaceholder}</option>
                        {t.types.map((type, index) => (
                          <option
                            key={type}
                            value={[
                              'sole_proprietorship',
                              'partnership',
                              'corporation',
                              'cooperative',
                              'other'
                            ][index]}
                          >
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field-group">
                      <label htmlFor="businessSize">{t.size} <span>*</span></label>
                      <select
                        id="businessSize"
                        value={form.businessSize}
                        onFocus={() => setActiveField('businessSize')}
                        onChange={event => updateField('businessSize', event.target.value)}
                        required
                      >
                        <option value="">{t.sizePlaceholder}</option>
                        {['micro', 'small', 'medium'].map((size, index) => (
                          <option key={size} value={size}>{t.sizes[index]}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field-group">
                    <label htmlFor="businessLocation">{t.location} <span>*</span></label>
                    <input
                      id="businessLocation"
                      value={form.businessLocation}
                      onFocus={() => setActiveField('businessLocation')}
                      onChange={event => updateField('businessLocation', event.target.value)}
                      placeholder={t.locationPlaceholder}
                      maxLength={300}
                      required
                    />
                  </div>

                  <div className="voice-panel">
                    <div className="voice-icon">â—–</div>
                    <div className="voice-content">
                      <strong>{t.voiceTitle}</strong>
                      <p>{t.voiceHelp}</p>
                      {voiceMessage && <p className="voice-message" role="status">{voiceMessage}</p>}
                    </div>
                    <button
                      className={listening ? 'voice-button listening' : 'voice-button'}
                      type="button"
                      onClick={listening ? stopVoiceInput : startVoiceInput}
                    >
                      {listening ? t.stop : t.voiceButton}
                    </button>
                  </div>

                  {error && <p className="error-message" role="alert">{error}</p>}

                  <div className="privacy-note">
                    <span className="privacy-icon">â™§</span>
                    <div>
                      <strong>{t.privacy}</strong>
                      <p>{t.privacyHelp}</p>
                    </div>
                  </div>

                  <button className="primary-button" type="submit">
                    {t.review}
                    <span aria-hidden="true">â†’</span>
                  </button>
                </form>
              </>
                        ) : reviewerDashboardOpen ? (
              <div className="review-screen">
                <div className="card-heading">
                  <div>
                    <span className="section-number">REVIEWER</span>
                    <h2>Ownership review queue</h2>
                    <p>Review pending ownership claims. Decisions and reasons are recorded in the audit history.</p>
                  </div>
                </div>

                <div className="status-note">
                  <strong>Pending claims</strong>
                  <span>{reviewerClaims.length} claim(s)</span>
                </div>

                {reviewerLoading && reviewerClaims.length === 0 ? (
                  <p className="review-notice">Loading reviewer queue...</p>
                ) : reviewerClaims.length === 0 ? (
                  <p className="review-notice">There are no pending ownership claims to review.</p>
                ) : (
                  reviewerClaims.map(claim => (
                    <div className="review-details" key={claim.ownership_id}>
                      <div className="review-row"><span>Business</span><strong>{claim.business_name || claim.display_name || 'Unnamed business'}</strong></div>
                      <div className="review-row"><span>Business activity</span><strong>{claim.business_activity || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Business type</span><strong>{claim.business_type || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Business size (self-declared)</span><strong>{claim.business_size || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Business location</span><strong>{claim.business_location || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Occupation</span><strong>{claim.occupation || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Service area</span><strong>{claim.service_area || 'Not provided'}</strong></div>
                      <div className="review-row"><span>Information status</span><strong>{claim.verification_status || 'Not available'}</strong></div>
                      <div className="review-row"><span>Claim submitted</span><strong>{new Date(claim.created_at).toLocaleString()}</strong></div>

                      <div className="field-group">
                        <label htmlFor={`review-reason-${claim.ownership_id}`}>Review reason (required)</label>
                        <textarea
                          id={`review-reason-${claim.ownership_id}`}
                          value={reviewReasons[claim.ownership_id] || ''}
                          onChange={event => setReviewReasons(previous => ({
                            ...previous,
                            [claim.ownership_id]: event.target.value
                          }))}
                          maxLength={1000}
                          rows={3}
                          placeholder="Explain the basis for your decision."
                        />
                      </div>

                      <div className="field-row">
                        <button
                          className="primary-button"
                          type="button"
                          disabled={!((reviewReasons[claim.ownership_id] || '').trim()) || reviewActionLoading === claim.ownership_id}
                          onClick={() => void submitOwnershipDecision(claim.ownership_id, 'approve')}
                        >
                          {reviewActionLoading === claim.ownership_id ? 'Submitting...' : 'Approve claim'}
                        </button>
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={!((reviewReasons[claim.ownership_id] || '').trim()) || reviewActionLoading === claim.ownership_id}
                          onClick={() => void submitOwnershipDecision(claim.ownership_id, 'reject')}
                        >
                          Reject claim
                        </button>
                      </div>
                    </div>
                  ))
                )}

                {error && <p className="error-message" role="alert">{error}</p>}

                <button
                  className="secondary-button"
                  type="button"
                  disabled={reviewerLoading}
                  onClick={() => void loadReviewerQueue()}
                >
                  Refresh queue
                </button>

                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setReviewerDashboardOpen(false);
                    void loadOwnerDashboard();
                  }}
                >
                  Back to my dashboard
                </button>

                <button className="secondary-button" type="button" onClick={handleLogout}>
                  {t.logout}
                </button>
              </div>
            ) : dashboardOpen ? (

              <div className="review-screen">
                <div className="card-heading">
                  <div>
                    <span className="section-number">MY ACCOUNT</span>
                    <h2>My business dashboard</h2>
                    <p>Your business identities and ownership review records.</p>
                  </div>
                </div>

                <div className="status-note">
                  <strong>My records</strong>
                  <span>{ownerBusinesses.length} record(s)</span>
                </div>

                {ownerBusinesses.length === 0 ? (
                  <p className="review-notice">
                    No ownership records were found for this account yet.
                    You can return to business registration to submit a profile.
                  </p>
                ) : (
                  ownerBusinesses.map((business, index) => (
                    <div className="review-details" key={business.ownership_id || business.id}>
                      <div className="review-row">
                        <span>Business</span>
                        <strong>{business.business_name || business.display_name || 'Unnamed business'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Business activity</span>
                        <strong>{business.business_activity || 'Not provided'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Business type</span>
                        <strong>{business.business_type || 'Not provided'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Business size (self-declared)</span>
                        <strong>{business.business_size || 'Not provided'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Business location</span>
                        <strong>{business.business_location || 'Not provided'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Information status</span>
                        <strong>{business.verification_status || 'Not available'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Ownership review</span>
                        <strong>{business.ownership_status || business.status || 'Not available'}</strong>
                      </div>
                      <div className="review-row">
                        <span>Profile visibility</span>
                        <strong>{business.visibility || 'Not available'}</strong>
                      </div>
                      {index < ownerBusinesses.length - 1 && (
                        <div className="review-notice">End of record {index + 1}</div>
                      )}
                    </div>
                  ))
                )}

                <p className="review-notice">
                  Business details may be self-declared. A submitted record or account
                  sign-in does not independently verify identity or ownership.
                </p>

                {error && <p className="error-message" role="alert">{error}</p>}

                                <button
                  className="primary-button"
                  type="button"
                  onClick={() => void loadReviewerQueue()}
                  disabled={reviewerLoading}
                >
                  {reviewerLoading ? 'Loading reviewer queue...' : 'Open reviewer dashboard'}
                </button>
<button
                  className="secondary-button"
                  type="button"
                  onClick={() => setDashboardOpen(false)}
                >
                  Back to registration
                </button>

                <button className="secondary-button" type="button" onClick={handleLogout}>
                  {t.logout}
                </button>
              </div>
            ) : registrationResult ? (
              <div className="review-screen">
                <div className="card-heading">
                  <div>
                    <span className="section-number">COMPLETE</span>
                    <h2>{t.successTitle}</h2>
                    <p>{t.successHelp}</p>
                  </div>
                </div>

                <div className="status-note">
                  <strong>{t.selfDeclared}</strong>
                  <span>{t.pending}</span>
                </div>

                <div className="review-details">
                  <div className="review-row">
                    <span>{t.identityId}</span>
                    <strong>{registrationResult.identityId}</strong>
                  </div>
                  <div className="review-row">
                    <span>{t.ownershipId}</span>
                    <strong>{registrationResult.ownershipId}</strong>
                  </div>
                  <div className="review-row">
                    <span>{t.verificationStatus}</span>
                    <strong>{registrationResult.verificationStatus}</strong>
                  </div>
                  <div className="review-row">
                    <span>{t.ownershipStatus}</span>
                    <strong>{registrationResult.ownershipStatus}</strong>
                  </div>
                </div>

                <p className="review-notice">{t.privateNotice}</p>

                <button
                  className="primary-button"
                  type="button"
                  onClick={() => void loadOwnerDashboard()}
                  disabled={dashboardLoading}
                >
                  {dashboardLoading ? 'Loading dashboard...' : 'View my dashboard'}
                </button>

                <button className="secondary-button" type="button" onClick={handleLogout}>
                  {t.logout}
                </button>
              </div>
            ) : (
              <div className="review-screen">
                <div className="card-heading">
                  <div>
                    <span className="section-number">02 / 02</span>
                    <h2>{t.reviewTitle}</h2>
                    <p>{t.reviewHelp}</p>
                  </div>
                  <div className="progress-indicator">
                    <span className="progress-active" />
                    <span className="progress-active" />
                  </div>
                </div>

                <div className="review-details">
                  {Object.entries(form).map(([key, value]) => (
                    <div className="review-row" key={key}>
                      <span>{fieldLabels[key as FieldName]}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>

                <div className="status-note">
                  <strong>{t.selfDeclared}</strong>
                  <span>{t.pending}</span>
                </div>

                <p className="review-notice">{t.reviewNotice}</p>

                <div className="auth-panel">
                  {accountMode === 'login' && (
                    <>
                      <h3>{t.loginTitle}</h3>
                      <p>{t.loginHelp}</p>

                      {token ? (
                        <div className="signed-in-note">
                          <strong>Signed in</strong>
                          <span>{accountEmail}</span>
                        </div>
                      ) : (
                        <>
                          <form id="registration-auth-form" onSubmit={handleLoginAndSubmit}>
                            <div className="field-group">
                              <label htmlFor="identifier">{t.identifier}</label>
                              <input
                                id="identifier"
                                type="text"
                                autoComplete="username"
                                value={identifier}
                                onChange={event => setIdentifier(event.target.value)}
                                placeholder={t.identifierPlaceholder}
                                required
                              />
                            </div>

                            <div className="field-group">
                              <label htmlFor="password">{t.password}</label>
                              <input
                                id="password"
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={event => setPassword(event.target.value)}
                                placeholder={t.passwordPlaceholder}
                                required
                              />
                            </div>
                          </form>

                          <p className="review-notice">{t.loginNote}</p>

                          <button
                            className="primary-button"
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              const formElement = document.getElementById('registration-auth-form') as HTMLFormElement | null
                              if (formElement) {
                                formElement.requestSubmit()
                              } else {
                                void submitWithCurrentSession()
                              }
                            }}
                          >
                            {submitting ? t.signingIn : t.loginSubmit}
                            <span aria-hidden="true">â†’</span>
                          </button>

                          <button
                            className="secondary-button auth-logout"
                            type="button"
                            onClick={() => {
                              setAccountMode('register')
                              setError('')
                              setAuthNotice('')
                            }}
                          >
                            Create an account
                          </button>
                        </>
                      )}

                      {token && (
                        <button
                          className="secondary-button auth-logout"
                          type="button"
                          onClick={handleLogout}
                        >
                          {t.logout}
                        </button>
                      )}
                    </>
                  )}

                  {accountMode === 'register' && (
                    <>
                      <h3>Create your InclusiveID account</h3>
                      <p>Provide at least the contact method you want to verify.</p>

                      <form onSubmit={handleCreateAccount}>
                        <div className="field-group">
                          <label htmlFor="signup-email">Email address</label>
                          <input
                            id="signup-email"
                            type="email"
                            autoComplete="email"
                            value={signupEmail}
                            onChange={event => setSignupEmail(event.target.value)}
                            placeholder="you@example.com"
                          />
                        </div>

                        <div className="field-group">
                          <label htmlFor="signup-phone">Mobile number</label>
                          <input
                            id="signup-phone"
                            type="tel"
                            autoComplete="tel"
                            value={signupPhone}
                            onChange={event => setSignupPhone(event.target.value)}
                            placeholder="+639171234567"
                          />
                          <p className="review-notice">Use international format, for example +639171234567.</p>
                        </div>

                        <div className="field-group">
                          <label htmlFor="verification-method">Verify using</label>
                          <select
                            id="verification-method"
                            value={verificationMethod}
                            onChange={event => setVerificationMethod(event.target.value as VerificationMethod)}
                          >
                            <option value="email">Email</option>
                            <option value="sms">SMS</option>
                          </select>
                        </div>

                        <div className="field-group">
                          <label htmlFor="signup-password">Password</label>
                          <input
                            id="signup-password"
                            type="password"
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={128}
                            value={signupPassword}
                            onChange={event => setSignupPassword(event.target.value)}
                            placeholder="At least 12 characters"
                            required
                          />
                        </div>

                        <button className="primary-button" type="submit" disabled={submitting}>
                          {submitting ? 'Creating account...' : 'Create account'}
                          <span aria-hidden="true">â†’</span>
                        </button>
                      </form>

                      <button className="secondary-button auth-logout" type="button" onClick={returnToLogin}>
                        Back to sign in
                      </button>
                    </>
                  )}

                  {accountMode === 'verify' && (
                    <>
                      <h3>Verify your contact</h3>

                      {pendingVerificationChannel === 'sms' ? (
                        <>
                          <p>Enter the six-digit code from your SMS message.</p>
                          <form onSubmit={handleVerifySms}>
                            <div className="field-group">
                              <label htmlFor="verification-otp">Six-digit verification code</label>
                              <input
                                id="verification-otp"
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                pattern="[0-9]{6}"
                                maxLength={6}
                                value={verificationOtp}
                                onChange={event => setVerificationOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                                placeholder="123456"
                                required
                              />
                            </div>
                            <button className="primary-button" type="submit" disabled={submitting}>
                              {submitting ? 'Verifying...' : 'Verify phone number'}
                              <span aria-hidden="true">â†’</span>
                            </button>
                          </form>
                        </>
                      ) : (
                        <p className="review-notice">
                          Open the verification link sent to your email address. After the verification page confirms success, return here and sign in.
                        </p>
                      )}

                      <button className="secondary-button auth-logout" type="button" onClick={returnToLogin}>
                        Back to sign in
                      </button>
                    </>
                  )}

                  {error && <p className="error-message" role="alert">{error}</p>}
                  {authNotice && <p className="review-notice" role="status">{authNotice}</p>}
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={handleEditAfterFailure}
                >
                  ← {t.back}
                </button>
              </div>
            )}
          </div>

          <aside className="side-panel">
            <div className="side-art">
              <div className="art-orbit orbit-one" />
              <div className="art-orbit orbit-two" />
              <div className="art-center">ID</div>
              <span className="art-star star-one">✦</span>
              <span className="art-star star-two">✧</span>
            </div>

            <h3>Every enterprise deserves an identity.</h3>
            <p>From neighborhood stores to growing enterprises, every livelihood deserves to be recognized.</p>

            <div className="side-divider" />

            <div className="side-feature">
              <span>01</span>
              <div>
                <strong>Owner-controlled</strong>
                <p>You remain in control of your information.</p>
              </div>
            </div>

            <div className="side-feature">
              <span>02</span>
              <div>
                <strong>Privacy first</strong>
                <p>Your profile starts private.</p>
              </div>
            </div>

            <div className="side-feature">
              <span>03</span>
              <div>
                <strong>Built for inclusion</strong>
                <p>Accessible registration in your language.</p>
              </div>
            </div>
          </aside>
        </section>
      </main>

      <footer>
        <span>InclusiveID</span>
        <span>{t.footer}</span>
      </footer>
    </div>
  )

  async function submitWithCurrentSession() {
    const fakeEvent = {
      preventDefault: () => {}
    } as React.FormEvent<HTMLFormElement>

    await handleLoginAndSubmit(fakeEvent)
  }
}

export default App
