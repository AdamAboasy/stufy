'use client';

/** القياس (أدمن): أرقام محسوبة من الأحداث المسجّلة، مش مكتوبة بإيد. */
import { Suspense } from 'react';
import { MeasurementDashboard } from '../../../../src/components/admin/MeasurementDashboard';

export default function MeasurementPage() {
  return (
    <Suspense fallback={<div className="min-h-[40vh]" aria-busy="true" />}>
      <MeasurementDashboard isArabic />
    </Suspense>
  );
}
