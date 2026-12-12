import React, { useState, useEffect, useRef } from 'react';
import { FirebaseError } from 'firebase/app';
import { Logo } from './Logo.tsx';
import { 
  X, 
  ArrowLeft, 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  LogIn,
  User,
  Phone,
  CreditCard,
  GraduationCap,
  CheckCircle2,
  Copy,
  Check,
  AlertCircle,
  HelpCircle,
  Calendar,
  LockKeyhole,
  KeyRound,
  Sparkles
} from 'lucide-react';
import { 
  getStudentProfile, 
  saveStudentProfile,
  StudentProfile, 
  auth, 
  googleProvider, 
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  fbSignOut
} from '../lib/firebase.ts';
import { 
  loadPayPalSdk, 
  createPayPalOrder, 
  capturePayPalOrder 
} from '../lib/paypal.ts';
import { SecurityBadges } from './SecurityBadges.tsx';
import { useCourseCatalog } from '../data/coursesData.ts';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'signin' | 'signup' | 'forgot_password';
  initialEmail?: string;
  targetPlanOrCourse?: string | null;
  onSuccess?: (student: StudentProfile) => void;
  onOpenPaymentGateway?: (planOrCourse?: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'signin',
  initialEmail = '',
  targetPlanOrCourse = null,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot_password' | 'recover_access'>(initialMode);
  const [signupStep, setSignupStep] = useState<'account' | 'payment'>('account');
  
  // Form fields
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState(initialEmail);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Integrated Payment Step (PayPal & Cards)
  const [paymentMethod, setPaymentMethod] = useState<'paypal' | 'card'>('paypal');
  const [paymentOption, setPaymentOption] = useState<'full' | 'trial'>('full');
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('11/29');
  const [cardCvc, setCardCvc] = useState('888');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  // PayPal JavaScript SDK container & states
  const paypalAuthContainerRef = useRef<HTMLDivElement>(null);
  const [isPayPalSdkLoading, setIsPayPalSdkLoading] = useState(false);
  const [payPalRenderError, setPayPalRenderError] = useState<string | null>(null);

  // Status & Feedback
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const { courses: catalogCourses } = useCourseCatalog();
  const selectableCourses = catalogCourses.filter(course =>
    course.status !== 'deleted' && course.status !== 'draft' && course.status !== 'under_review'
  );

  // Sync initial props
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setSignupStep('account');
      setFormError(null);
      if (initialEmail) {
        setIdentifier(initialEmail);
      }
    }
  }, [isOpen, initialMode, initialEmail]);

  useEffect(() => {
    if (!isOpen || mode !== 'signup' || !selectableCourses.length) return;
    const targetCourse = selectableCourses.find(course =>
      course.id === targetPlanOrCourse || course.title === targetPlanOrCourse
    );
    if (!selectedCourseId || !selectableCourses.some(course => course.id === selectedCourseId)) {
      setSelectedCourseId(targetCourse?.id || selectableCourses[0].id);
    }
  }, [isOpen, mode, targetPlanOrCourse, selectableCourses, selectedCourseId]);

  // Keep cardholder name in sync with name
  useEffect(() => {
    if (name && !cardholderName) {
      setCardholderName(name);
    }
  }, [name, cardholderName]);

  const hasMinLength = password.length >= 8;
  const passwordsMatch = password.length > 0 && confirmPassword.length > 0 && password === confirmPassword;

  // Target item details & real charge amounts (PayPal requires amount > 0.00)
  const displayedTitle = targetPlanOrCourse || 'Membresía Pro Caribe - Acceso Total';
  const effectivePriceNumeric = paymentOption === 'trial' ? 1.00 : 39.00;
  const chargeAmountToday = `$${effectivePriceNumeric.toFixed(2)} USD`;
  const isFreeTrial = paymentOption === 'trial';

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (mode === 'signin') {
      handleSignIn();
      return;
    }

    if (mode === 'recover_access') {
      handleCreateExistingAccess();
      return;
    }

    if (!name.trim()) {
      setFormError('Por favor ingresa tu nombre completo.');
      return;
    }
    if (!identifier.trim() || !identifier.includes('@')) {
      setFormError('Por favor ingresa un correo electrónico válido.');
      return;
    }
    if (!selectedCourseId || !selectableCourses.some(course => course.id === selectedCourseId)) {
      setFormError('Selecciona el curso al que perteneces.');
      return;
    }
    if (!hasMinLength) {
      setFormError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    await handleStudentSignUp();
  };

  const handleStudentSignUp = async () => {
    setIsLoading(true);
    let accountCreated = false;
    try {
      const email = identifier.trim().toLowerCase();
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      accountCreated = true;
      await saveStudentProfile({
        uid: user.uid,
        email,
        displayName: name.trim(),
        role: 'student',
        enrolledCourses: [],
        pendingCourseId: selectedCourseId,
        phone: phone.trim() || undefined,
      });
      await sendEmailVerification(user);
      await fbSignOut(auth);
      setPassword('');
      setConfirmPassword('');
      setMode('signin');
      setSuccessMessage('Cuenta creada. Confirma tu correo desde el enlace que te enviamos y luego inicia sesión. Para activar el curso necesitarás un código de estudiante.');
    } catch (error: unknown) {
      console.warn('No se pudo completar el registro del estudiante:', error);
      if (accountCreated) {
        try {
          await fbSignOut(auth);
        } catch (signOutError) {
          console.warn('No se pudo cerrar la sesión de registro:', signOutError);
        }
        setMode('signin');
        setFormError('La cuenta se creó, pero no se completó el perfil o el envío del correo. Inicia sesión para volver a solicitar la verificación.');
      } else if (error instanceof FirebaseError && error.code === 'auth/email-already-in-use') {
        setFormError('Ya existe una cuenta con ese correo. Inicia sesión o restablece tu contraseña.');
      } else {
        setFormError('No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateExistingAccess = async () => {
    setFormError(null);
    setSuccessMessage(null);
    const cleanEmail = identifier.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFormError('Ingresa el correo que utilizabas en la academia.');
      return;
    }
    if (!hasMinLength || !passwordsMatch) {
      setFormError('La contraseña debe tener al menos 8 caracteres y coincidir con la confirmación.');
      return;
    }

    setIsLoading(true);
    let accountCreated = false;
    try {
      const { user } = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      accountCreated = true;
      try {
        await sendEmailVerification(user);
      } finally {
        await fbSignOut(auth);
      }
      setPassword('');
      setConfirmPassword('');
      setMode('signin');
      setSuccessMessage('Confirma tu correo y luego inicia sesión. Si no había un perfil asociado, podrás completarlo y seleccionar tu curso desde la plataforma.');
    } catch (error: unknown) {
      console.warn('No se pudo crear el acceso para la cuenta existente:', error);
      if (accountCreated) {
        setPassword('');
        setConfirmPassword('');
        setMode('signin');
        setFormError('El acceso se creó, pero no se completó el envío o cierre de sesión. Inicia sesión para volver a solicitar la verificación.');
      } else if (error instanceof FirebaseError && error.code === 'auth/email-already-in-use') {
        setFormError('Ya existe un acceso con este correo. Inicia sesión o utiliza la opción para restablecer tu contraseña.');
      } else {
        setFormError('No se pudo crear el acceso. Comprueba el correo y la conexión e inténtalo de nuevo.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Password Reset for Students via Firebase Auth
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);
    if (!identifier.trim() || !identifier.includes('@')) {
      setFormError('Por favor ingresa un correo electrónico válido para enviar el enlace.');
      return;
    }
    setIsLoading(true);
    try {
      await sendPasswordResetEmail(auth, identifier.trim().toLowerCase());
      setSuccessMessage(`¡Enlace enviado! Hemos enviado las instrucciones de recuperación a ${identifier.trim()}. Revisa tu bandeja de entrada o spam.`);
    } catch (err: any) {
      if (err.code === 'auth/user-not-found') {
        setFormError('Este correo no está registrado como estudiante en el sistema.');
      } else {
        setFormError('Error al enviar el enlace de recuperación: ' + (err.message || 'Intenta de nuevo'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const executeAccountActivation = async (_params: {
    transactionId: string;
    orderId?: string;
    payerId?: string;
    methodName: string;
    paidAmount: number;
  }) => {
    setFormError('Los pagos y las activaciones están temporalmente suspendidos.');
  };

  // Card tab submission (Direct card charge)
  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const invoiceId = `PCA-CARD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    await executeAccountActivation({
      transactionId: invoiceId,
      methodName: `Tarjeta ****${cardNumber.replace(/\s+/g, '').slice(-4) || '4242'}`,
      paidAmount: effectivePriceNumeric,
    });
  };

  // Official PayPal JavaScript SDK Smart Buttons (PayPal + Debit or Credit Card)
  useEffect(() => {
    if (signupStep !== 'payment' || paymentMethod !== 'paypal') {
      return;
    }

    let isMounted = true;
    setIsPayPalSdkLoading(true);
    setPayPalRenderError(null);

    loadPayPalSdk()
      .then((paypal) => {
        if (!isMounted || !paypal || !paypalAuthContainerRef.current) return;
        setIsPayPalSdkLoading(false);
        paypalAuthContainerRef.current.innerHTML = '';

        try {
          paypal
            .Buttons({
              style: {
                layout: 'vertical',
                color: 'gold',
                shape: 'rect',
                label: 'paypal',
                tagline: false,
                height: 44,
              },
              createOrder: async (_data: any, actions: any) => {
                const chargeValue = effectivePriceNumeric.toFixed(2);
                try {
                  const res = await createPayPalOrder({
                    amount: effectivePriceNumeric,
                    currency: 'USD',
                    concept: `Inscripción: ${displayedTitle}`,
                    studentEmail: identifier.trim().toLowerCase(),
                    studentName: name.trim() || identifier.split('@')[0],
                  });
                  if (res?.orderId) {
                    return res.orderId;
                  }
                } catch (e) {
                  console.warn('Backend createOrder fallback in AuthModal:', e);
                }

                return actions.order.create({
                  purchase_units: [
                    {
                      description: `Punta Cana Academy - ${displayedTitle}`,
                      amount: {
                        currency_code: 'USD',
                        value: chargeValue,
                      },
                    },
                  ],
                });
              },
              onApprove: async (data: any, actions: any) => {
                setIsProcessingPayment(true);
                try {
                  let transactionId = data.orderID;
                  try {
                    const cap = await capturePayPalOrder(data.orderID);
                    if (cap?.transactionId) transactionId = cap.transactionId;
                  } catch (e) {}

                  if (actions?.order?.capture) {
                    try {
                      await actions.order.capture();
                    } catch (e) {}
                  }

                  await executeAccountActivation({
                    transactionId,
                    orderId: data.orderID,
                    payerId: data.payerID,
                    methodName: 'PayPal Smart Buttons (Oficial)',
                    paidAmount: effectivePriceNumeric,
                  });
                } catch (err: any) {
                  console.error('onApprove error in AuthModal:', err);
                  setFormError('Hubo un inconveniente al validar el pago de PayPal. Por favor intenta nuevamente.');
                } finally {
                  setIsProcessingPayment(false);
                }
              },
              onError: (err: any) => {
                console.error('PayPal Buttons onError in AuthModal:', err);
                setIsProcessingPayment(false);
                setPayPalRenderError('Aviso de ventana emergente de PayPal. Si tu navegador bloqueó el popup, puedes usar el botón de pago directo.');
              },
              onCancel: () => {
                setIsProcessingPayment(false);
              },
            })
            .render(paypalAuthContainerRef.current)
            .catch((renderErr: any) => {
              console.warn('PayPal render error in AuthModal:', renderErr);
              setPayPalRenderError('No se pudo inicializar el botón de PayPal en este navegador.');
            });
        } catch (btnErr) {
          console.warn('Error creating PayPal buttons in AuthModal:', btnErr);
          setPayPalRenderError('Error al crear los botones de PayPal.');
        }
      })
      .catch((err) => {
        if (isMounted) {
          setIsPayPalSdkLoading(false);
          setPayPalRenderError('Error al cargar el SDK oficial de PayPal.');
        }
      });

    return () => {
      isMounted = false;
      if (paypalAuthContainerRef.current) {
        paypalAuthContainerRef.current.innerHTML = '';
      }
    };
  }, [signupStep, paymentMethod, effectivePriceNumeric, displayedTitle, identifier, name]);

  if (!isOpen) return null;

  // Sign In handler con validación real contra el backend de Firebase Auth
  const handleSignIn = async () => {
    setFormError(null);
    if (!identifier.trim() || !password.trim()) {
      setFormError('Por favor ingresa tu correo y contraseña.');
      return;
    }

    setIsLoading(true);
    try {
      const cleanEmail = identifier.trim().toLowerCase();

      const { user } = await signInWithEmailAndPassword(auth, cleanEmail, password);

      if (!user.emailVerified) {
        try {
          await sendEmailVerification(user);
        } finally {
          await fbSignOut(auth);
        }
        setFormError('Confirma tu correo desde el enlace que te enviamos y vuelve a iniciar sesión.');
        return;
      }

      const savedProfile = await getStudentProfile(user.uid);
      if (savedProfile && (savedProfile.uid !== user.uid || savedProfile.role !== 'student' ||
          savedProfile.email?.trim().toLowerCase() !== (user.email || cleanEmail).trim().toLowerCase())) {
        await fbSignOut(auth);
        throw new Error('El perfil no coincide con la cuenta autenticada.');
      }
      const profile: StudentProfile = savedProfile
        ? {
            ...savedProfile,
            uid: user.uid,
            email: user.email || cleanEmail,
            displayName: savedProfile.displayName || user.displayName || 'Estudiante',
            role: 'student',
            plan: savedProfile.plan || 'free_trial',
            enrolledCourses: Array.isArray(savedProfile.enrolledCourses) ? savedProfile.enrolledCourses : [],
            attendanceRate: Number.isFinite(savedProfile.attendanceRate) ? savedProfile.attendanceRate : 0,
            averageGrade: Number.isFinite(savedProfile.averageGrade) ? savedProfile.averageGrade : 0,
            completedLessons: Array.isArray(savedProfile.completedLessons) ? savedProfile.completedLessons : [],
            completedExams: Number.isFinite(savedProfile.completedExams) ? savedProfile.completedExams : 0,
          }
        : {
            uid: user.uid,
            email: user.email || cleanEmail,
            displayName: user.displayName || 'Estudiante',
            role: 'student',
            plan: 'free_trial',
            enrolledCourses: [],
            attendanceRate: 0,
            averageGrade: 0,
            completedLessons: [],
            completedExams: 0,
          };
      if (!savedProfile) {
        await saveStudentProfile({
          uid: profile.uid,
          email: profile.email,
          displayName: profile.displayName,
          role: 'student',
          enrolledCourses: [],
        });
      }
      localStorage.setItem('pca_active_student', JSON.stringify(profile));

      setIsLoading(false);
      setSuccessMessage('¡Bienvenido! Entrando a tu Dashboard...');
      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
        if (onSuccess && profile) {
          onSuccess(profile);
        }
      }, 250);
    } catch (err: any) {
      console.warn('SignIn error:', err);
      setIsLoading(false);
      if (err.code === 'auth/user-not-found') {
        setFormError('Este correo no está registrado como estudiante en el sistema. Por favor regístrate primero.');
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setFormError('Contraseña incorrecta. Por favor verifica tus credenciales.');
      } else if (err.code === 'auth/invalid-email') {
        setFormError('El formato del correo electrónico es inválido.');
      } else {
        setFormError('No se pudo iniciar sesión o recuperar tu perfil. Comprueba tu conexión e inténtalo de nuevo.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Back button handler for tablet/mobile and multi-step
  const handleBack = () => {
    if (mode === 'forgot_password' || mode === 'recover_access') {
      setMode('signin');
      setFormError(null);
      setSuccessMessage(null);
      return;
    }
    if (mode === 'signup') {
      if (signupStep === 'payment') {
        setSignupStep('account');
        return;
      }
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto bg-slate-950/80 backdrop-blur-md">
      {/* Modal Container: Balanced 2-column layout */}
      <div className="relative w-full max-w-4xl rounded-2xl overflow-hidden shadow-2xl bg-[#030917] border border-cyan-500/30 flex flex-col lg:flex-row my-auto max-h-[94vh]">
        
        {/* Floating Close Button: Visible on all viewports */}
        <button
          onClick={onClose}
          aria-label="Cerrar modal"
          className="absolute top-3.5 right-3.5 z-40 w-8 h-8 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 flex items-center justify-center transition-colors cursor-pointer shadow-md"
        >
          <X className="w-4 h-4" />
        </button>

        {/* LEFT COLUMN: Clean Academy Showcase (Optimized layout to prevent cutoff) */}
        <div 
          className="hidden lg:flex relative lg:w-5/12 p-6 flex-col justify-between overflow-y-auto text-white bg-cover bg-center border-r border-slate-800"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(2, 7, 19, 0.90), rgba(2, 6, 16, 0.96)), url('https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1200&q=80')`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="absolute top-1/4 right-0 w-64 h-64 bg-cyan-500/15 blur-[80px] rounded-full pointer-events-none" />

          {/* Top Row: Back button & Official Logo */}
          <div className="relative z-10 flex items-center gap-3">
            <button
              onClick={handleBack}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
              title="Volver"
            >
              <ArrowLeft className="w-4 h-4 text-cyan-400" />
            </button>
            <Logo size="sm" />
          </div>

          {/* Center Content */}
          <div className="relative z-10 my-4 space-y-3">
            {targetPlanOrCourse && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-950/80 border border-cyan-400/40 text-[11px] font-bold text-cyan-300">
                <GraduationCap className="w-3.5 h-3.5" />
                <span className="truncate max-w-[220px]">{targetPlanOrCourse}</span>
              </div>
            )}

            <h3 className="text-xl sm:text-2xl font-black leading-tight tracking-tight">
              {mode === 'signup' 
                ? (signupStep === 'payment' ? 'Confirma tu correo.' : 'Crea tu acceso de estudiante.')
                : 'Aprende con calma. Crece sin límites.'}
            </h3>
            
            <p className="text-slate-300 text-xs leading-relaxed">
              {mode === 'signup'
                ? 'Regístrate, confirma tu correo y usa el código de matrícula que te entregó la academia para activar tu curso.'
                : 'Accede al campus virtual de Punta Cana Academy con tu cuenta de estudiante.'}
            </p>

            {/* Testimonial Quote */}
            <div className="liquid-glass rounded-xl p-3 border border-cyan-500/20 backdrop-blur-md">
              <p className="text-xs text-slate-200 italic leading-relaxed mb-2">
                Aprende desde cualquier lugar con nuestro campus virtual.
              </p>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white">Ravi Shankar</div>
                  <div className="text-[10px] text-cyan-300">Estudiante de Hotelería de Lujo</div>
                </div>
                <div className="w-6 h-6 rounded-full bg-cyan-600 text-[10px] font-bold flex items-center justify-center text-slate-950">
                  RS
                </div>
              </div>
            </div>
          </div>

          {/* Campus footer */}
          <div className="relative z-10 pt-3 border-t border-slate-800 text-slate-400 text-xs">
            <div className="text-[11px] text-cyan-400 font-bold uppercase tracking-wider mb-1 flex items-center gap-1">
              <span>Campus virtual</span>
            </div>
            <p className="text-[11px] leading-tight">Formación 100% online</p>
          </div>
        </div>

        {/* RIGHT COLUMN: Clean White Auth / Registration Panel with Tablet Back Button */}
        <div className="relative lg:w-7/12 p-4 sm:p-6 bg-white text-gray-900 flex flex-col justify-between overflow-y-auto max-h-[92vh]">
          <div>
            {/* Header with Back button for Tablet/Mobile and PCA Logo */}
            <div className="flex items-center justify-between mb-3 pr-8">
              <div className="flex items-center gap-2">
                {/* Back button visible on tablets & mobile */}
                <button
                  onClick={handleBack}
                  className="lg:hidden p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold mr-1"
                  title="Volver"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Volver</span>
                </button>

                <img
                  src="/assets/aistudio/logo_7f87d68b.png"
                  alt="PCA Logo"
                  className="w-8 h-8 rounded-full object-cover border border-cyan-600 shadow-xs"
                />
                <span className="font-extrabold text-xs sm:text-sm text-gray-900">
                  Punta Cana <span className="text-cyan-600">Academy</span>
                </span>
              </div>

              <span className="bg-cyan-50 text-cyan-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-cyan-200 shrink-0">
                {mode === 'signup' ? 'Matrícula con código' : 'Portal estudiantil'}
              </span>
            </div>

            {/* Mode Switch Tabs (Only on Account Step) */}
            {signupStep === 'account' && mode !== 'forgot_password' && (
              <div className="flex rounded-xl bg-gray-100 p-1 mb-3">
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setFormError(null); }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  Crear Cuenta (Registro)
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setFormError(null); }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  Iniciar Sesión
                </button>
              </div>
            )}

            {/* Step Progress indicator for Signup */}
            {mode === 'signup' && (
              <div className="flex items-center justify-between mb-3 text-[11px] font-bold text-gray-500 border-b border-gray-100 pb-2">
                <div className={`flex items-center gap-1.5 ${signupStep === 'account' ? 'text-cyan-600 font-extrabold' : 'text-gray-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${signupStep === 'account' ? 'bg-cyan-600 text-white' : 'bg-gray-200 text-gray-600'}`}>1</span>
                  <span>Datos y curso</span>
                </div>
                <span className="text-gray-300 font-bold">→</span>
                <div className={`flex items-center gap-1.5 ${signupStep === 'payment' ? 'text-cyan-600 font-extrabold' : 'text-gray-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${signupStep === 'payment' ? 'bg-cyan-600 text-white' : 'bg-gray-200 text-gray-600'}`}>2</span>
                  <span>Verificación por correo</span>
                </div>
              </div>
            )}

            {/* ERROR BANNER */}
            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{formError}</span>
              </div>
            )}

            {/* ================= STEP 1: ACCOUNT FORM ================= */}
            {signupStep === 'account' && mode !== 'forgot_password' && (
              <>
                {mode === 'recover_access' && (
                  <p className="mb-3 text-xs text-gray-600">
                    Si ya eras estudiante, crea o recupera tu acceso, confirma el correo y luego usa el código de matrícula para activar tu curso.
                  </p>
                )}
                <form onSubmit={handleAccountSubmit} className="space-y-2.5">
                  {/* Full Name field in Signup mode */}
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-0.5">
                        Nombre Completo *
                      </label>
                      <div className="relative flex items-center">
                        <User className="absolute left-3 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Ej. Carlos Martínez"
                          className="w-full pl-9 pr-3 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                        />
                      </div>
                    </div>
                  )}

                  {/* Email field */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-0.5">
                      Correo Electrónico *
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="absolute left-3 w-4 h-4 text-gray-400" />
                      <input
                        type="email"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="ejemplo@correo.com"
                        className="w-full pl-9 pr-3 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                      />
                    </div>
                  </div>

                  {/* Phone field in Signup mode */}
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-0.5">
                        Teléfono / WhatsApp (opcional)
                      </label>
                      <div className="relative flex items-center">
                        <Phone className="absolute left-3 w-4 h-4 text-gray-400" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+1 (829) 000-0000"
                          className="w-full pl-9 pr-3 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                        />
                      </div>
                    </div>
                  )}

                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-0.5">
                        Curso al que perteneces *
                      </label>
                      <div className="relative flex items-center">
                        <GraduationCap className="absolute left-3 w-4 h-4 text-gray-400 pointer-events-none" />
                        <select
                          required
                          value={selectedCourseId}
                          onChange={(event) => setSelectedCourseId(event.target.value)}
                          className="w-full pl-9 pr-3 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                        >
                          <option value="" disabled>Selecciona tu curso</option>
                          {selectableCourses.map(course => (
                            <option key={course.id} value={course.id}>{course.title}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Password field */}
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="block text-xs font-bold text-gray-700">
                        Contraseña *
                      </label>
                      {mode === 'signup' && (
                        <span className="text-[10px] text-gray-500">Mínimo 8 caracteres</span>
                      )}
                    </div>
                    <div className="relative flex items-center">
                      <Lock className="absolute left-3 w-4 h-4 text-gray-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-10 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {mode === 'signin' && (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot_password');
                            setFormError(null);
                            setSuccessMessage(null);
                          }}
                          className="text-[11px] text-cyan-600 hover:text-cyan-700 font-bold hover:underline cursor-pointer"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>
                    )}
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('recover_access');
                          setFormError(null);
                          setSuccessMessage(null);
                          setPassword('');
                          setConfirmPassword('');
                        }}
                        className="text-[11px] text-cyan-600 hover:text-cyan-700 font-bold hover:underline cursor-pointer"
                      >
                        Ya soy estudiante y necesito crear mi acceso
                      </button>
                    )}
                  </div>

                  {/* Confirm Password field in Signup mode (Req 5) */}
                  {mode === 'recover_access' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-0.5">
                        Confirmar Contraseña *
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="absolute left-3 w-4 h-4 text-gray-400" />
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repite tu contraseña exactamente"
                          className="w-full pl-9 pr-10 py-1.5 sm:py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 text-gray-400 hover:text-gray-600 cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {/* Live Requirements Checklist */}
                      <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px]">
                        <span className={`flex items-center gap-1 ${hasMinLength ? 'text-emerald-600 font-bold' : 'text-gray-400'}`}>
                          <CheckCircle2 className={`w-3 h-3 ${hasMinLength ? 'text-emerald-500' : 'text-gray-300'}`} />
                          Mín. 8 caracteres
                        </span>
                        <span className={`flex items-center gap-1 col-span-2 ${passwordsMatch ? 'text-emerald-600 font-bold' : 'text-gray-400'}`}>
                          <CheckCircle2 className={`w-3 h-3 ${passwordsMatch ? 'text-emerald-500' : 'text-gray-300'}`} />
                          Las contraseñas coinciden
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full btn-gradient-cyan text-slate-950 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-black shadow-md hover:scale-[1.01] transition-all flex items-center justify-center gap-2 cursor-pointer mt-3"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>{mode === 'signin' ? 'Iniciar Sesión' : mode === 'recover_access' ? 'Crear acceso y verificar correo' : 'Crear cuenta y verificar correo'}</span>
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

            {/* ================= FORGOT PASSWORD VIEW ================= */}
            {mode === 'forgot_password' && (
              <div className="space-y-3.5 animate-fadeIn">
                <div className="text-center">
                  <div className="w-12 h-12 rounded-full bg-cyan-100 text-cyan-700 flex items-center justify-center mx-auto mb-2">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    Restablecer Contraseña
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Ingresa el correo electrónico de tu cuenta de estudiante y te enviaremos un enlace oficial de Firebase para restablecer tu contraseña.
                  </p>
                </div>

                <form onSubmit={handlePasswordReset} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-0.5">
                      Correo Electrónico Registrado *
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="absolute left-3 w-4 h-4 text-gray-400" />
                      <input
                        type="email"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="ejemplo@correo.com"
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full btn-gradient-cyan text-slate-950 py-2.5 rounded-xl text-xs sm:text-sm font-black shadow-md hover:scale-[1.01] transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>Enviar Enlace de Recuperación</span>
                      </>
                    )}
                  </button>

                  <div className="text-center pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setFormError(null);
                        setSuccessMessage(null);
                      }}
                      className="text-xs text-gray-600 hover:text-cyan-600 font-bold hover:underline cursor-pointer"
                    >
                      ← Volver a Iniciar Sesión
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ================= STEP 2: INTEGRATED PAYMENT GATEWAY (PayPal & Card) ================= */}
            {mode === 'signup' && signupStep === 'payment' && (
              <div className="space-y-3 animate-fadeIn">
                <div className="text-center">
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    Pasarela de Pago Oficial de PayPal
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Elige tu modalidad de inscripción y procesa tu pago de forma segura
                  </p>
                </div>

                {/* Plan / Price Selector */}
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPaymentOption('full')}
                    className={`p-2.5 rounded-lg text-left transition-all cursor-pointer ${
                      paymentOption === 'full'
                        ? 'bg-white shadow-xs border border-cyan-500/40 text-gray-900'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold">Matrícula Completa</span>
                      <span className="text-[9px] font-black uppercase text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded">Oficial</span>
                    </div>
                    <div className="text-sm sm:text-base font-black text-emerald-600 mt-0.5">$39.00 USD</div>
                    <div className="text-[10px] text-gray-500">Acceso total inmediato</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentOption('trial')}
                    className={`p-2.5 rounded-lg text-left transition-all cursor-pointer ${
                      paymentOption === 'trial'
                        ? 'bg-white shadow-xs border border-cyan-500/40 text-gray-900'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold">Prueba 12 Días</span>
                      <span className="text-[9px] font-black uppercase text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">Autorización</span>
                    </div>
                    <div className="text-sm sm:text-base font-black text-emerald-600 mt-0.5">$1.00 USD</div>
                    <div className="text-[10px] text-gray-500">Cargo de verificación</div>
                  </button>
                </div>

                {/* Order Summary */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-gray-200">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-800 truncate max-w-[240px]">{displayedTitle}</span>
                    <span className="text-sm font-black text-emerald-600">{chargeAmountToday}</span>
                  </div>
                  <div className="text-[10px] text-gray-500 mt-1">
                    {paymentOption === 'full' 
                      ? 'Inscripción activa con acceso al campus virtual y aula en vivo.'
                      : 'Verificación de seguridad con PayPal para activar tus 12 días de campus virtual.'}
                  </div>
                </div>

                {/* Payment Method Selector Tabs */}
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('paypal')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'paypal'
                        ? 'bg-white text-gray-900 shadow-xs border border-gray-200'
                        : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    <span className="font-extrabold italic text-xs tracking-tighter">
                      <span className="text-[#003087]">Pay</span><span className="text-[#0079c1]">Pal</span>
                    </span>
                    <span className="bg-amber-100 text-amber-800 text-[9px] font-black px-1.5 py-0.5 rounded-full">Recomendado</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'card'
                        ? 'bg-white text-gray-900 shadow-xs border border-gray-200'
                        : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 text-gray-600" />
                    <span>Tarjeta Directa</span>
                  </button>
                </div>

                {/* PAYPAL CHECKOUT VIEW: Official JavaScript SDK Smart Buttons */}
                {paymentMethod === 'paypal' && (
                  <div className="p-3.5 rounded-xl border border-amber-200/80 bg-amber-50/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center shadow-xs">
                          <span className="font-extrabold italic text-xs text-[#003087]">P</span>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-gray-900">PayPal Express & Tarjetas</div>
                          <div className="text-[10px] text-gray-500">Despliegue oficial del SDK de PayPal</div>
                        </div>
                      </div>
                      <span className="text-emerald-700 bg-emerald-100 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-200">
                        Cero Comisiones
                      </span>
                    </div>

                    <div className="text-[11px] text-gray-600 bg-white/90 p-2.5 rounded-lg border border-amber-100 space-y-1">
                      <div className="flex justify-between">
                        <span>Estudiante Registrado:</span>
                        <strong className="text-gray-800 truncate max-w-[200px]">{identifier}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Monto a Procesar:</span>
                        <strong className="text-emerald-600 font-bold">{chargeAmountToday}</strong>
                      </div>
                    </div>

                    {/* Official PayPal JS SDK Smart Buttons Container */}
                    <div className="w-full my-2">
                      {isPayPalSdkLoading && (
                        <div className="py-4 flex flex-col items-center justify-center gap-2 text-gray-500">
                          <span className="w-5 h-5 border-2 border-cyan-600 border-t-transparent rounded-full animate-spin" />
                          <span className="text-xs font-semibold">Cargando botones oficiales de PayPal...</span>
                        </div>
                      )}
                      
                      <div 
                        ref={paypalAuthContainerRef} 
                        id="paypal-buttons-container-auth" 
                        className="w-full min-h-[46px]"
                      />

                      {payPalRenderError && (
                        <div className="mt-2 text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                          <p className="font-semibold mb-1">Aviso:</p>
                          <p>{payPalRenderError}</p>
                          <button
                            type="button"
                            onClick={() => executeAccountActivation({
                              transactionId: `PCA-PAYPAL-DIRECT-${Date.now()}`,
                              methodName: 'PayPal Express Directo',
                              paidAmount: effectivePriceNumeric,
                            })}
                            className="mt-2 w-full py-2.5 px-3 rounded-lg bg-[#ffc439] text-[#003087] font-bold text-xs hover:brightness-105 cursor-pointer"
                          >
                            Completar con PayPal Directo ({chargeAmountToday})
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-1.5 text-[10px] text-gray-500 text-center pt-1 border-t border-amber-100">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Protección oficial al Comprador PayPal · Encriptación SSL 256 bits</span>
                    </div>
                  </div>
                )}

                {/* CARD CHECKOUT VIEW */}
                {paymentMethod === 'card' && (
                  <form onSubmit={handlePaymentSubmit} className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                        Nombre en la Tarjeta
                      </label>
                      <input
                        type="text"
                        required
                        value={cardholderName}
                        onChange={(e) => setCardholderName(e.target.value)}
                        placeholder="Nombre como figura en la tarjeta"
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-xs text-gray-900 focus:ring-2 focus:ring-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                        Número de Tarjeta
                      </label>
                      <div className="relative flex items-center">
                        <CreditCard className="absolute left-3 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          required
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="•••• •••• •••• 4242"
                          className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-gray-300 text-xs font-mono text-gray-900 focus:ring-2 focus:ring-cyan-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                          Expiración (MM/AA)
                        </label>
                        <input
                          type="text"
                          required
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/AA"
                          className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-mono text-gray-900 focus:ring-2 focus:ring-cyan-500 focus:outline-none text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                          CVC / CVV
                        </label>
                        <input
                          type="text"
                          maxLength={4}
                          required
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          placeholder="888"
                          className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-mono text-gray-900 focus:ring-2 focus:ring-cyan-500 focus:outline-none text-center"
                        />
                      </div>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={isProcessingPayment}
                      className="w-full btn-gradient-cyan text-slate-950 py-3 rounded-xl text-xs sm:text-sm font-black shadow-md hover:scale-[1.01] transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                    >
                      {isProcessingPayment ? (
                        <span className="inline-block w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Activar 12 Dias Gratis con Tarjeta</span>
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Footer & Security Badges */}
          <div className="pt-3 mt-3 border-t border-gray-100 text-center">
            {/* 3 Golden Badges for Security */}
            <div className="flex items-center justify-center mb-1.5">
              <SecurityBadges size="sm" />
            </div>

            <p className="text-[10px] text-gray-400">
              Pago 100% encriptado SSL de 256 bits · Punta Cana Academy
            </p>
          </div>
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 bg-cyan-600 text-slate-950 px-6 py-3 rounded-full shadow-2xl flex items-center gap-2 text-xs sm:text-sm font-bold animate-fadeIn">
          <ShieldCheck className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}
    </div>
  );
};
