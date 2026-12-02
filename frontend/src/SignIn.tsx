import { useState, type FormEvent } from 'react'
import { signIn, type SessionUser, type SignInError } from './api'
import { IconEye, IconEyeOff, IconFile } from './Icons'

const ERROR_MESSAGES: Record<SignInError, string> = {
  invalid_credentials: 'El email o la contraseña no son correctos.',
  rate_limited: 'Demasiados intentos fallidos. Esperá unos minutos y volvé a intentar.',
  unavailable: 'No se pudo conectar con el servidor. Volvé a intentar.',
}

interface Props {
  onSignedIn: (user: SessionUser) => void
}

function SignIn({ onSignedIn }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<SignInError | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    const result = await signIn(email, password)
    setSubmitting(false)
    if (result.ok) onSignedIn(result.user)
    else setError(result.error)
  }

  return (
    <main className="sign-in-page">
      <div className="sign-in-card">
        <div className="sign-in-brand">
          <span className="brand-mark">
            <IconFile size={22} />
          </span>
          <h1>Iniciar sesión</h1>
          <p className="sign-in-subtitle">Cuentas de proveedores</p>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)}>
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              placeholder="nombre@restaurante.com.ar"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Contraseña
            <div className="password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </button>
            </div>
          </label>
          {error !== null && (
            <p role="alert" className="error-banner">
              {ERROR_MESSAGES[error]}
            </p>
          )}
          <button type="submit" disabled={submitting}>
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <p className="sign-in-help">¿Olvidaste tu contraseña? Pedile a un administrador que la restablezca.</p>
      </div>
    </main>
  )
}

export default SignIn
