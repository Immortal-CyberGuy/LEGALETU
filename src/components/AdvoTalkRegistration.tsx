import { uploadRequest } from '../services/directUploads';
import { useState, type FormEvent } from 'react';
import { Check, CheckCircle, Eye, EyeOff } from 'lucide-react';
import LocalizedText from './LocalizedText';
import { advoRequest } from '../services/advoTalk';

const specializations = ['Criminal Law', 'Civil Law', 'Corporate Law', 'Family Law', 'Property Law', 'Labor Law', 'Tax Law', 'Constitutional Law', 'Environmental Law', 'Intellectual Property', 'Immigration Law', 'Banking Law', 'Insurance Law', 'Consumer Protection'];
const languages = ['English', 'Hindi', 'Bengali', 'Telugu', 'Tamil', 'Marathi', 'Gujarati', 'Kannada', 'Malayalam', 'Oriya', 'Punjabi', 'Urdu'];
const states = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Dadra and Nagar Haveli and Daman and Diu', 'Lakshadweep'];
const emptyProfile = { fullName: '', email: '', phone: '', password: '', confirmPassword: '', barCouncilNumber: '', experience: '', education: '', courtsPracticing: '', consultationFee: '', city: '', state: '', bio: '' };
type Field = keyof typeof emptyProfile;
type Group = 'specializations' | 'languages';
type Props = { onNavigate: (section: string) => void };
const inputClass = 'mt-2 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200';

export default function AdvoTalkRegistration({ onNavigate }: Props) {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(emptyProfile);
  const [groups, setGroups] = useState<Record<Group, string[]>>({ specializations: [], languages: [] });
  const [photo, setPhoto] = useState<File | null>(null);
  const [documents, setDocuments] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  function edit(name: Field, value: string) {
    setProfile(prev => ({ ...prev, [name]: value }));
    setError('');
  }
  function input(name: Field, label: string, placeholder: string, type = 'text') {
    const password = type === 'password';
    return <label className="block text-sm font-medium text-gray-700">
      <LocalizedText text={label} />
      <span className="relative block">
        <input name={name} className={inputClass} type={password && showPassword ? 'text' : type}
          placeholder={placeholder} required value={profile[name]} onChange={event => edit(name, event.target.value)}
          autoComplete={password ? 'new-password' : name === 'fullName' ? 'name' : undefined}
          minLength={password ? 6 : undefined} maxLength={password ? 200 : undefined} min={type === 'number' ? 0 : undefined} step={name === 'consultationFee' ? '0.01' : undefined} />
        {name === 'password' && <button type="button" aria-label={showPassword ? 'Hide passwords' : 'Show passwords'} className="absolute right-3 top-5 text-gray-500" onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
      </span>
    </label>;
  }
  function choices(name: Group, label: string, options: string[]) {
    return <fieldset><legend className="mb-2 text-sm font-medium text-gray-700"><LocalizedText text={label} /></legend>
      <div className="flex flex-wrap gap-2">{options.map(value => {
        const selected = groups[name].includes(value);
        return <button type="button" key={value} aria-pressed={selected} onClick={() => {
          setGroups(prev => ({ ...prev, [name]: prev[name].includes(value) ? prev[name].filter(x => x !== value) : [...prev[name], value] }));
          setError('');
        }} className={'rounded-full border px-3 py-1.5 text-sm ' + (selected ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-blue-50')}><LocalizedText text={value} /></button>;
      })}</div></fieldset>;
  }
  function longField(name: Field, label: string, placeholder: string, required = true) {
    return <label className="block text-sm font-medium text-gray-700"><LocalizedText text={label} />
      <textarea className={inputClass} rows={3} name={name} required={required} value={profile[name]} placeholder={placeholder} onChange={e => edit(name, e.target.value)} />
    </label>;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    if (step === 1 && profile.password !== profile.confirmPassword) { setError('Passwords do not match.'); return; }
    if (step === 2 && (!groups.specializations.length || !groups.languages.length)) { setError('Choose at least one specialization and one language.'); return; }
    if (step < 3) { setStep(step + 1); return; }
    const data = new FormData();
    Object.entries(profile).forEach(([name, value]) => data.set(name, value));
    data.set('specializations', groups.specializations.join(','));
    data.set('languages', groups.languages.join(','));
    if (photo) data.append('profilePhoto', photo);
    documents.forEach(doc => data.append('documents', doc));
    setSubmitting(true);
    try {
      await advoRequest('/api/advocate-auth/register', await uploadRequest('registration', data));
      setStep(4);
      setProfile(emptyProfile);
      setPhoto(null);
      setDocuments([]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Registration failed. Please try again.');
    } finally { setSubmitting(false); }
  }

  return <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 px-4 py-12">
    <div className="mx-auto max-w-4xl overflow-hidden rounded-3xl bg-white shadow-2xl">
      <header className="bg-gradient-to-r from-blue-600 to-indigo-700 px-8 py-6 text-center text-white">
        <h1 className="text-3xl font-bold"><LocalizedText text="Advocate Registration" /></h1>
        <p className="mt-2 text-blue-100"><LocalizedText text="Join our platform and connect with clients seeking legal assistance" /></p>
      </header>
      <ol className="flex justify-between gap-2 bg-gray-50 px-6 py-4">
        {['Personal', 'Professional', 'Details', 'Complete'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className="flex flex-col items-center gap-2 text-xs text-gray-600">
          <span className={'flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ' + (index + 1 <= step ? 'bg-blue-600 text-white' : 'bg-gray-200')}>{step > index + 1 ? <Check size={16} /> : index + 1}</span>
          <LocalizedText text={label} />
        </li>)}
      </ol>
      {step < 4 ? <form onSubmit={submit}>
        <div className="space-y-6 px-6 py-8 sm:px-8" key={step}>
          <h2 className="text-xl font-semibold text-gray-800"><LocalizedText text={['Personal Information', 'Professional Information', 'Additional Details'][step - 1]} /></h2>
          {step === 1 && <p className="text-sm text-gray-600"><LocalizedText text="Your name appears on your profile. Your email and phone are private." /></p>}
          {step === 1 && <div className="grid gap-6 md:grid-cols-2">
            {input('fullName','Full Name','Enter your full name')}
            {input('email','Email Address','Enter your email','email')}
            {input('phone','Phone Number','Enter your phone number','tel')}
            {input('password','Password','Create a password','password')}
            {input('confirmPassword','Confirm Password','Confirm your password','password')}
          </div>}
          {step === 2 && <>
            <p className="text-sm text-gray-600"><LocalizedText text="Your enrollment number and practice details appear on your consultation profile." /></p>
            <div className="grid gap-6 md:grid-cols-2">{input('barCouncilNumber','Enrollment Number','Enter your Enrollment Number')}{input('experience','Years of Experience','Years of experience','number')}</div>
            {choices('specializations','Specializations',specializations)}
            {choices('languages','Languages',languages)}
            {longField('education','Education','Enter your educational qualifications')}
            {longField('courtsPracticing','Courts Practicing','e.g., Supreme Court, High Court, District Court (comma separated)',false)}
          </>}
          {step === 3 && <>
            <div className="grid gap-6 md:grid-cols-2">{input('consultationFee','Consultation Fee (₹)','Enter consultation fee','number')}{input('city','City','Enter your city')}
              <label className="text-sm font-medium text-gray-700"><LocalizedText text="State" /><select className={inputClass} name="state" value={profile.state} onChange={e => edit('state',e.target.value)} required><option value="">Select your state</option>{states.map(state => <option key={state}>{state}</option>)}</select></label>
              <label className="text-sm font-medium text-gray-700"><LocalizedText text="Profile Photo" /><input name="profilePhoto" className={inputClass} type="file" accept="image/jpeg,image/png" onChange={e => setPhoto(e.target.files?.[0] ?? null)} />{photo && <span className="mt-1 block">{photo.name}</span>}</label>
            </div>
            {longField('bio','Professional Bio','Write a brief professional bio')}
            <label className="block text-sm font-medium text-gray-700"><LocalizedText text="Supporting Documents" />
              <input type="file" multiple name="documents" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className={inputClass} onChange={e => setDocuments(Array.from(e.target.files ?? []))} />
              <span className="mt-1 block text-xs text-gray-500"><LocalizedText text="Supporting documents stay private on this server. Use fictional documents for the demo." /></span>
              {!!documents.length && <span className="block">{documents.map(doc => doc.name).join(', ')}</span>}
            </label>
          </>}
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{error}</p>}
        </div>
        <div className="flex justify-between bg-gray-50 px-6 py-5 sm:px-8">
          <button type="button" disabled={step === 1 || submitting} onClick={() => { setError(''); setStep(step - 1); }} className="rounded-xl border px-6 py-3 disabled:opacity-50"><LocalizedText text="Previous" /></button>
          <button type="submit" disabled={submitting} className={'rounded-xl px-6 py-3 text-white disabled:opacity-50 ' + (step === 3 ? 'bg-green-600' : 'bg-blue-600')}><LocalizedText text={submitting ? 'Submitting...' : step === 3 ? 'Submit Application' : 'Next'} /></button>
        </div>
      </form> : <div className="p-8 text-center">
        <CheckCircle className="mx-auto h-16 w-16 text-green-600" /><h2 className="mb-3 mt-4 text-2xl font-bold"><LocalizedText text="Registration Successful!" /></h2>
        <p className="text-gray-600"><LocalizedText text="Sign in to the advocate portal to receive consultations on this server." /></p>
        <div className="mt-5 flex flex-wrap justify-center gap-3"><button onClick={() => onNavigate('advocate-portal')} className="rounded-xl bg-blue-600 px-6 py-3 text-white"><LocalizedText text="Sign In as Advocate" /></button>
        <button onClick={() => onNavigate('home')} className="rounded-xl border px-6 py-3"><LocalizedText text="Return to Home" /></button></div>
      </div>}
    </div>
  </div>;
}