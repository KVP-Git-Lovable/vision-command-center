import {createFileRoute,useNavigate} from '@tanstack/react-router';
import {useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {Button} from '@/components/ui/button';
import {toast} from 'sonner';
export const Route=createFileRoute('/reset-password')({head:()=>({meta:[{title:'Reset password · Quickapp Vision'},{name:'description',content:'Set a new Quickapp Vision password.'},{property:'og:title',content:'Reset your Quickapp Vision password'},{property:'og:description',content:'Securely set a new password.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Reset});
function Reset(){const [password,setPassword]=useState(''),navigate=useNavigate();return <form className="panel vision-form mx-auto mt-16 max-w-md p-8" onSubmit={async e=>{e.preventDefault();const {error}=await supabase.auth.updateUser({password});if(error)toast.error(error.message);else{toast.success('Password updated');void navigate({to:'/'})}}}><h1 className="text-xl">Set a new password</h1><label>New password<input type="password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label><Button>Update password</Button></form>}
