'use client';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, ErrorBox, Field, Modal, Notice, PageHeader, Spinner, Table, useAction } from '@/components/ui';
import { fmtTime, pve, usePve } from '@/lib/client';

export default function Access() {
  const { data: users, mutate: mu, error } = usePve<any[]>('/access/users?full=1', 20000);
  const { data: groups } = usePve<any[]>('/access/groups');
  const { data: roles } = usePve<any[]>('/access/roles');
  const { data: acl, mutate: ma } = usePve<any[]>('/access/acl');
  const { run, busy, error: aerr, msg } = useAction();
  const [nu, setNu] = useState({ userid: '', password: '', realm: 'pve', email: '' });
  const [na, setNa] = useState({ path: '/', role: 'PVEAdmin', ugid: '' });
  const [open, setOpen] = useState(false);
  const [aclOpen, setAclOpen] = useState(false);
  return (
    <>
      <PageHeader title="Users & permissions" sub="Proxmox accounts, API tokens, roles and access control." actions={<Btn variant="primary" onClick={() => setOpen(true)}>+ New user</Btn>} />
      <div className="mb-3 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      <Card title="Users" pad={false} className="mb-4">
        {!users ? <Spinner /> : (
          <Table head={['User', 'Name', 'Email', 'Enabled', 'Expires', 'API tokens', '']}>
            {users.map((u) => (
              <tr key={u.userid}>
                <td className="td font-medium">{u.userid}</td><td className="td">{[u.firstname, u.lastname].filter(Boolean).join(' ')}</td><td className="td">{u.email}</td>
                <td className="td"><Badge tone={u.enable === 0 ? 'red' : 'green'}>{u.enable === 0 ? 'disabled' : 'enabled'}</Badge></td><td className="td">{u.expire ? fmtTime(u.expire) : 'never'}</td>
                <td className="td">{(u.tokens || []).map((t: any) => <Badge key={t.tokenid} tone="blue">{t.tokenid}{t.privsep === 0 ? '' : ' (privsep)'}</Badge>)}</td>
                <td className="td">{u.userid !== 'root@pam' && <Btn size="sm" variant="danger" onClick={() => run('d' + u.userid, async () => { if (!confirmAction(`Delete user ${u.userid}?`)) return; await pve('DELETE', `/access/users/${encodeURIComponent(u.userid)}`); mu(); })}><Trash2 className="h-3.5 w-3.5" /></Btn>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card title="Permissions (ACL)" pad={false} className="mb-4" actions={<Btn size="sm" onClick={() => setAclOpen(true)}>+ Grant</Btn>}>
        <Table head={['Path', 'User / group / token', 'Role', 'Propagate', '']} empty={(acl || []).length ? undefined : 'No ACL entries.'}>
          {(acl || []).map((a, i) => (
            <tr key={i}><td className="td font-mono text-xs">{a.path}</td><td className="td">{a.ugid} <span className="text-xs text-slate-400">({a.type})</span></td><td className="td"><Badge tone="blue">{a.roleid}</Badge></td><td className="td">{a.propagate ? 'yes' : 'no'}</td>
              <td className="td"><Btn size="sm" variant="danger" onClick={() => run('acl' + i, async () => { if (!confirmAction('Remove this permission?')) return; await pve('PUT', '/access/acl', { path: a.path, roles: a.roleid, [a.type === 'group' ? 'groups' : a.type === 'token' ? 'tokens' : 'users']: a.ugid, delete: 1 }); ma(); })}><Trash2 className="h-3.5 w-3.5" /></Btn></td></tr>
          ))}
        </Table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Groups" pad={false}><Table head={['Group', 'Comment', 'Members']} empty={(groups || []).length ? undefined : 'No groups.'}>{(groups || []).map((g) => <tr key={g.groupid}><td className="td font-medium">{g.groupid}</td><td className="td">{g.comment}</td><td className="td text-xs">{g.users}</td></tr>)}</Table></Card>
        <Card title="Roles" pad={false}><div className="max-h-80 overflow-auto"><Table head={['Role', 'Privileges']}>{(roles || []).map((r) => <tr key={r.roleid}><td className="td font-medium">{r.roleid}</td><td className="td text-xs text-slate-500">{r.privs || '–'}</td></tr>)}</Table></div></Card>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="New user">
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2"><Field label="User ID" className="col-span-2"><input className="input" value={nu.userid} onChange={(e) => setNu({ ...nu, userid: e.target.value })} /></Field>
            <Field label="Realm"><select className="input" value={nu.realm} onChange={(e) => setNu({ ...nu, realm: e.target.value })}><option value="pve">pve</option><option value="pam">pam</option></select></Field></div>
          <Field label="Password (min 8)"><input type="password" className="input" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></Field>
          <Btn variant="primary" busy={busy === 'nu'} onClick={() => run('nu', async () => { await pve('POST', '/access/users', { userid: `${nu.userid}@${nu.realm}`, password: nu.password, email: nu.email }); setOpen(false); mu(); }, 'User created')}>Create</Btn>
          <p className="text-xs text-slate-500">pam users must also exist as Linux accounts on the host.</p>
        </div>
      </Modal>
      <Modal open={aclOpen} onClose={() => setAclOpen(false)} title="Grant permission">
        <div className="space-y-3">
          <Field label="Path" hint="/, /vms, /vms/100, /storage/local …"><input className="input" value={na.path} onChange={(e) => setNa({ ...na, path: e.target.value })} /></Field>
          <Field label="User (e.g. bob@pve)"><select className="input" value={na.ugid} onChange={(e) => setNa({ ...na, ugid: e.target.value })}><option value="">– select –</option>{(users || []).map((u) => <option key={u.userid}>{u.userid}</option>)}</select></Field>
          <Field label="Role"><select className="input" value={na.role} onChange={(e) => setNa({ ...na, role: e.target.value })}>{(roles || []).map((r) => <option key={r.roleid}>{r.roleid}</option>)}</select></Field>
          <Btn variant="primary" disabled={!na.ugid} busy={busy === 'acl'} onClick={() => run('acl', async () => { await pve('PUT', '/access/acl', { path: na.path, roles: na.role, users: na.ugid, propagate: 1 }); setAclOpen(false); ma(); }, 'Permission granted')}>Grant</Btn>
        </div>
      </Modal>
    </>
  );
}
