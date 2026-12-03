import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LoginPage } from '../pages/LoginPage'

const mockSignIn = vi.fn()
const mockSignUp = vi.fn()
const mockVerifySignUpOtp = vi.fn()
const mockResendSignUpOtp = vi.fn()
const mockSendPasswordReset = vi.fn()

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    signIn: mockSignIn,
    signUp: mockSignUp,
    verifySignUpOtp: mockVerifySignUpOtp,
    resendSignUpOtp: mockResendSignUpOtp,
    sendPasswordReset: mockSendPasswordReset,
  }),
}))

describe('LoginPage registration OTP flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSignUp.mockResolvedValue({ error: null, needsEmailConfirmation: true })
    mockVerifySignUpOtp.mockResolvedValue({ error: null })
    mockResendSignUpOtp.mockResolvedValue({ error: null })
  })

  it('collects name, email, password, transitions to OTP entry, and verifies OTP', async () => {
    render(<LoginPage />)

    fireEvent.click(screen.getByRole('button', { name: /create an account/i }))

    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: 'Arun Menon' },
    })
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'arun@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'secret123' },
    })

    fireEvent.click(screen.getByRole('button', { name: /register & send otp/i }))

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith('arun@example.com', 'secret123', 'Arun Menon')
    })

    const otpInput = await screen.findByLabelText(/email otp code/i)
    fireEvent.change(otpInput, { target: { value: '482910' } })
    fireEvent.click(screen.getByRole('button', { name: /verify otp & activate account/i }))

    await waitFor(() => {
      expect(mockVerifySignUpOtp).toHaveBeenCalledWith('arun@example.com', '482910')
    })
  })
})
