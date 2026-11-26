import React, { useRef } from 'react';
import { Camera, Upload, Trash2, Image as ImageIcon, Sparkles, CheckCircle2 } from 'lucide-react';
import { AttachedPhoto } from '../types';

interface PhotoAttachmentCardProps {
  title: string;
  description: string;
  photo: AttachedPhoto | null;
  onPhotoChange: (photo: AttachedPhoto | null) => void;
  defaultSampleType: 'structural_beam' | 'lifting_rigging' | 'weld_inspection';
}

export const PhotoAttachmentCard: React.FC<PhotoAttachmentCardProps> = ({
  title,
  description,
  photo,
  onPhotoChange,
  defaultSampleType,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      onPhotoChange({
        id: `photo-${Date.now()}`,
        dataUrl: result,
        name: file.name,
        caption: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
        uploadedAt: new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    };
    reader.readAsDataURL(file);
  };

  // Generate crisp realistic technical photo representations as high-res canvas
  const handleLoadSample = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 500;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (defaultSampleType === 'structural_beam') {
      // Draw simulated shop fabrication / beam test photo
      const grad = ctx.createLinearGradient(0, 0, 800, 500);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 800, 500);

      // Shop floor perspective grid
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 800; i += 60) {
        ctx.beginPath();
        ctx.moveTo(i, 320);
        ctx.lineTo(i * 1.3 - 100, 500);
        ctx.stroke();
      }

      // Yellow crane gantry in background
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(40, 40, 720, 20);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(180, 20, 140, 30);

      // Heavy Universal Beam on steel trestles
      // Trestle 1
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(140, 290, 40, 80);
      // Trestle 2
      ctx.fillRect(620, 290, 40, 80);

      // Steel Universal Beam with oxide primer
      const beamGrad = ctx.createLinearGradient(0, 180, 0, 300);
      beamGrad.addColorStop(0, '#94a3b8');
      beamGrad.addColorStop(0.15, '#475569');
      beamGrad.addColorStop(0.5, '#334155');
      beamGrad.addColorStop(0.85, '#1e293b');
      beamGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(80, 220, 640, 80);

      // Flange highlights
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(80, 218, 640, 6);
      ctx.fillRect(80, 296, 640, 6);

      // Stenciled Component Mark
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('BM-101 · EN 1090-2 EXC2 · S355JR', 130, 265);

      // Mill heat batch stamp badge
      ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.fillRect(480, 240, 180, 28);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('HT# 884920 / EN 10204 3.1', 490, 258);

      // Photo timestamp overlay
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect(20, 450, 460, 32);
      ctx.fillStyle = '#fb7185';
      ctx.font = '13px monospace';
      ctx.fillText('SITE VERIFICATION · SYSPAL ACCESS PLATFORM · SYS-PF-101', 30, 471);

      onPhotoChange({
        id: `sample-beam-${Date.now()}`,
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        name: 'Beam_BM101_Shop_Fabrication.jpg',
        caption: 'Universal Beam BM-101 (S355JR) on fabrication trestles with heat number verification stamp prior to dispatch.',
        uploadedAt: new Date().toLocaleDateString('en-GB'),
      });
    } else if (defaultSampleType === 'lifting_rigging') {
      // Draw simulated site crane rigging / sling arrangement photo
      const skyGrad = ctx.createLinearGradient(0, 0, 0, 320);
      skyGrad.addColorStop(0, '#0284c7');
      skyGrad.addColorStop(1, '#bae6fd');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, 800, 500);

      // Construction site background
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, 360, 800, 140);

      // Mobile Crane Boom
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(100, 0);
      ctx.lineTo(390, 60);
      ctx.stroke();

      // Crane Hook Block
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(365, 60, 70, 70);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(375, 70, 50, 15);
      // Hook
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(400, 145, 20, 0, Math.PI);
      ctx.stroke();

      // Heavy 5t Red Webbing Slings
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 7;
      // Leg 1
      ctx.beginPath();
      ctx.moveTo(400, 160);
      ctx.lineTo(220, 310);
      ctx.stroke();
      // Leg 2
      ctx.beginPath();
      ctx.moveTo(400, 160);
      ctx.lineTo(340, 310);
      ctx.stroke();
      // Leg 3
      ctx.beginPath();
      ctx.moveTo(400, 160);
      ctx.lineTo(460, 310);
      ctx.stroke();
      // Leg 4
      ctx.beginPath();
      ctx.moveTo(400, 160);
      ctx.lineTo(580, 310);
      ctx.stroke();

      // Corner softeners / wear sleeves (Black)
      ctx.fillStyle = '#0f172a';
      [215, 335, 455, 575].forEach(x => {
        ctx.fillRect(x - 12, 300, 24, 25);
      });

      // Suspended Steel Beam
      ctx.fillStyle = '#475569';
      ctx.fillRect(140, 310, 520, 45);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(140, 308, 520, 6);
      ctx.fillRect(140, 349, 520, 6);

      // Text Callout Tag
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(20, 440, 480, 40);
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('LIFTING OPERATION · 4x 5.0t WEBBING SLINGS · CORNER SOFTENERS', 30, 465);

      onPhotoChange({
        id: `sample-lifting-${Date.now()}`,
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        name: 'Crane_Rigging_Setup_4Slings.jpg',
        caption: 'Tandem crane lift rigging verification: 4-leg polyester webbing sling basket hitch with fitted magnetic flange corner softeners.',
        uploadedAt: new Date().toLocaleDateString('en-GB'),
      });
    } else {
      // Weld inspection photo
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 800, 500);

      // Steel plate macro view
      ctx.fillStyle = '#475569';
      ctx.fillRect(100, 80, 600, 340);

      // Fillet weld bead
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(100, 250);
      for (let x = 100; x <= 700; x += 15) {
        ctx.arc(x, 250, 14, 0, Math.PI * 2);
      }
      ctx.fill();

      // NDT Dye Penetrant / Visual Inspection Callout
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.strokeRect(320, 210, 180, 80);

      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('VT PASS · ISO 5817 LEVEL B', 330, 200);

      onPhotoChange({
        id: `sample-weld-${Date.now()}`,
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        name: 'Weld_Inspection_VT_Report.jpg',
        caption: 'Visual testing (VT 100%) inspection of lifting lug fillet weld throat a=8mm per EN ISO 5817 Quality Level B.',
        uploadedAt: new Date().toLocaleDateString('en-GB'),
      });
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs transition-all hover:border-slate-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-syspal-tint border border-syspal-tint-border flex items-center justify-center text-syspal-red">
              <Camera className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold text-slate-900">{title}</h4>
            <span className="text-[11px] bg-syspal-tint text-syspal-red border border-syspal-tint-border px-2 py-0.5 rounded-full font-medium">
              Included in PDF Export
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">{description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Load sample high-resolution engineering photo to test PDF export"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Load Sample Photo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-syspal-red hover:bg-syspal-red-hover text-white inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Photo / Drawing</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>
      </div>

      {photo ? (
        <div className="mt-4 flex flex-col md:flex-row gap-4 items-start bg-slate-50 border border-slate-200 rounded-lg p-3">
          {/* Photo Thumbnail */}
          <div className="relative group shrink-0 w-full md:w-56 h-36 bg-slate-900 rounded-lg overflow-hidden border border-slate-300">
            <img
              src={photo.dataUrl}
              alt={photo.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/70 backdrop-blur-xs text-white text-[10px] px-2 py-0.5 rounded-sm font-mono">
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span>Ready for PDF</span>
            </div>
          </div>

          {/* Photo Details & Caption Editor */}
          <div className="flex-1 space-y-2.5 w-full">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-slate-600" />
                <span className="text-xs font-bold text-slate-800 truncate max-w-xs">{photo.name}</span>
                <span className="text-[10px] text-slate-400 font-mono">({photo.uploadedAt})</span>
              </div>
              <button
                type="button"
                onClick={() => onPhotoChange(null)}
                className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
                title="Remove photo"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Remove</span>
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Engineering Caption & Identification (Printed in PDF Report):
              </label>
              <textarea
                rows={2}
                value={photo.caption}
                onChange={(e) => onPhotoChange({ ...photo, caption: e.target.value })}
                placeholder="Enter caption e.g. Site lift setup with 4-leg slings and corner protection..."
                className="w-full text-xs font-sans p-2 border border-slate-300 rounded-lg bg-white text-slate-800 focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
              />
            </div>
            <p className="text-[11px] text-slate-500 italic">
              Tip: This image and description will appear directly in the exported PDF calculation sheet.
            </p>
          </div>
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 border-2 border-dashed border-slate-200 hover:border-syspal-red rounded-lg p-5 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-syspal-tint"
        >
          <Camera className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-700">Click to upload a site photo, fabrication photo, or inspection drawing</p>
          <p className="text-[11px] text-slate-500 mt-1">Supports PNG, JPG, WEBP. Embedded automatically alongside your inputs & calculations.</p>
        </div>
      )}
    </div>
  );
};
