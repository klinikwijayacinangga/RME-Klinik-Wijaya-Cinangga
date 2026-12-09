import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export const QrCodeBox: React.FC<QrCodeBoxProps> = ({
  value,
  size = 136,
  label,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!value) return null;

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div
        className="p-2 rounded-lg bg-white border border-slate-200 shadow-xs flex items-center justify-center"
        style={{ width: size + 16, height: size + 16 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label || `QR Code untuk ${value}`}
            width={size}
            height={size}
            className="block select-none"
          />
        ) : (
          <div
            className="bg-slate-100 animate-pulse rounded"
            style={{ width: size, height: size }}
          />
        )}
      </div>
      {label && (
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 text-center">
          {label}
        </span>
      )}
    </div>
  );
};
