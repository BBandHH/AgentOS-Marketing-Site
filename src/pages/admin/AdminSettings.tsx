import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/src/lib/api';

export default function AdminSettings() {
  const [loading, setLoading] = useState(false);
  const [values, setValues] = useState<any>({ contactEmail: 'hello@agentos.example', whatsappNumber: '+65 8888 8888' });

  useEffect(() => {
    apiFetch('/api/admin/settings')
      .then((r: any) => setValues((p: any) => ({ ...p, ...(r?.data || {}) })))
      .catch(() => {});
  }, []);

  const save = async () => {
    setLoading(true);
    try {
      await apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(values) });
      toast.success('已保存');
    } catch (e: any) {
      toast.error('保存失败', { description: e?.message || String(e) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-zinc-200 rounded-3xl p-6">
        <div className="text-xs font-black text-zinc-500">设置</div>
        <h1 className="mt-2 text-2xl font-black tracking-tight">独立站与私域配置</h1>
        <p className="mt-2 text-sm text-zinc-600">用于独立站的联系信息与私域渠道配置（示例版本）。</p>
      </div>

      <div className="bg-white border border-zinc-200 rounded-3xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <div className="text-xs font-black text-zinc-500">对外联系邮箱</div>
          <input value={values.contactEmail || ''} onChange={(e) => setValues((p: any) => ({ ...p, contactEmail: e.target.value }))} className="w-full bg-zinc-50 border border-zinc-200 rounded-2xl px-4 py-3 text-sm" />
          <div className="text-xs font-black text-zinc-500">WhatsApp 号码</div>
          <input value={values.whatsappNumber || ''} onChange={(e) => setValues((p: any) => ({ ...p, whatsappNumber: e.target.value }))} className="w-full bg-zinc-50 border border-zinc-200 rounded-2xl px-4 py-3 text-sm" />
        </div>

        <div className="space-y-3">
          <div className="text-xs font-black text-zinc-500">基础说明</div>
          <div className="text-sm text-zinc-700 leading-relaxed">
            这套后台用于一人公司与中小团队的私域增长：
            线索从独立站收集进入收件箱，后续可接入 WhatsApp/Email/CRM 与工作流编排系统，实现“获客 → 触达 → 入库 → 复盘”的闭环。
          </div>
          <button disabled={loading} onClick={save} className="inline-flex px-5 py-2.5 rounded-2xl bg-zinc-900 text-white font-black hover:bg-zinc-800 disabled:opacity-60">
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
