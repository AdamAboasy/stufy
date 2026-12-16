'use client';

/**
 * جدول الطلاب بـTanStack Table: ترتيب، بحث، صفحات، وإجراءات لكل صف.
 * البيانات نفسها بتيجي من كاش TanStack Query في `live.ts`، فمفيش قراءة زيادة.
 */
import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState
} from '@tanstack/react-table';
import { ArrowUpDown, Search, ShieldCheck } from 'lucide-react';
import type { Student } from '../../../src/types';

interface Props {
  students: Student[];
  onOpen: (student: Student) => void;
  onEdit: (student: Student) => void;
  onDelete?: (student: Student) => void;
  onToggleAdmin?: (student: Student) => void;
  canDelete?: boolean;
}

const dateOf = (value?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const STATUS_STYLE: Record<string, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Expired: 'bg-rose-50 text-rose-700 border-rose-200',
  Suspended: 'bg-amber-50 text-amber-800 border-amber-200',
  Pending: 'bg-slate-50 text-slate-600 border-slate-200'
};

export function StudentsTable({ students, onOpen, onEdit, onDelete, onToggleAdmin, canDelete = false }: Props) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'fullNameAr', desc: false }]);
  const [filter, setFilter] = useState('');

  const columns = useMemo<ColumnDef<Student>[]>(() => {
    return [
      {
        id: 'fullNameAr',
        accessorFn: row => row.fullNameAr || row.fullName,
        header: 'الطالب',
        cell: info => (
          <div className="text-start">
            <div className="text-xs font-bold text-slate-900">{info.row.original.fullNameAr || info.row.original.fullName}</div>
            <div className="text-[11px] text-slate-500" dir="ltr">{info.row.original.email}</div>
          </div>
        )
      },
      {
        id: 'studentId',
        accessorKey: 'studentId',
        header: 'الكود',
        cell: info => <span className="text-[11px] text-slate-600" dir="ltr">{String(info.getValue() ?? '')}</span>
      },
      {
        id: 'academicYearAr',
        accessorFn: row => row.academicYearAr || row.academicYear,
        header: 'السنة',
        cell: info => <span className="text-[11px] text-slate-600">{String(info.getValue() ?? '')}</span>
      },
      {
        id: 'subscriptionPlan',
        accessorKey: 'subscriptionPlan',
        header: 'الباقة',
        cell: info => <span className="text-[11px] font-bold text-brand-blue-dark">{String(info.getValue() ?? '')}</span>
      },
      {
        id: 'status',
        accessorKey: 'status',
        header: 'الحالة',
        cell: info => {
          const status = String(info.getValue() || '—');
          return (
            <span className={'inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-bold ' + (STATUS_STYLE[status] || STATUS_STYLE.Pending)}>
              {status}
            </span>
          );
        }
      },
      {
        id: 'lastActivity',
        accessorKey: 'lastActivity',
        header: 'آخر ظهور',
        cell: info => <span className="text-[11px] text-slate-600">{dateOf(info.getValue() as string)}</span>
      },
      {
        id: 'devices',
        accessorFn: row => row.registeredDevices?.length ?? 0,
        header: 'أجهزة',
        cell: info => <span className="text-[11px] text-slate-600">{String(info.getValue() ?? 0)}</span>
      },
      {
        id: 'actions',
        header: 'إجراءات',
        enableSorting: false,
        cell: info => {
          const student = info.row.original;
          return (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(student)}
                className="min-h-[36px] px-2.5 rounded-lg bg-brand-blue text-white text-[11px] font-bold"
              >
                الملف
              </button>
              <button
                type="button"
                onClick={() => onEdit(student)}
                className="min-h-[36px] px-2.5 rounded-lg border border-line text-[11px] font-bold text-slate-700"
              >
                تعديل
              </button>
              {onToggleAdmin && (
                <button
                  type="button"
                  onClick={() => onToggleAdmin(student)}
                  title={student.isAdmin ? 'إلغاء صلاحية الأدمن' : 'ترقية لأدمن'}
                  className="min-h-[36px] px-2 rounded-lg border border-line text-slate-600"
                >
                  <ShieldCheck className={'w-4 h-4 ' + (student.isAdmin ? 'text-emerald-600' : '')} aria-hidden="true" />
                </button>
              )}
              {onDelete && canDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(student)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-rose-200 text-rose-700 text-[11px] font-bold"
                >
                  حذف
                </button>
              )}
            </div>
          );
        }
      }
    ];
  }, [canDelete, onDelete, onEdit, onOpen, onToggleAdmin]);

  const table = useReactTable({
    data: students,
    columns,
    state: { sorting, globalFilter: filter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } }
  });

  return (
    <div className="rounded-2xl border border-line bg-surface-raised overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <label className="flex items-center gap-2 rounded-xl border border-line bg-white px-2.5 py-1.5">
          <Search className="w-4 h-4 text-slate-400" aria-hidden="true" />
          <input
            value={filter}
            onChange={event => setFilter(event.target.value)}
            placeholder="دوّر بالاسم أو الإيميل أو الكود"
            className="w-56 bg-transparent text-xs outline-none placeholder:text-slate-400"
          />
        </label>
        <span className="text-[11px] text-slate-500">
          {table.getFilteredRowModel().rows.length} من {students.length} طالب
        </span>
        <select
          value={table.getState().pagination.pageSize}
          onChange={event => table.setPageSize(Number(event.target.value))}
          className="ms-auto rounded-xl border border-line bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700"
        >
          {[10, 25, 50].map(size => (
            <option key={size} value={size}>{size} في الصفحة</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            {table.getHeaderGroups().map(group => (
              <tr key={group.id} className="bg-white/60">
                {group.headers.map(header => (
                  <th key={header.id} className="px-3 py-2 text-start text-[11px] font-black text-slate-500 whitespace-nowrap">
                    {header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-slate-800"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-xs text-slate-500">
                  مفيش نتايج مطابقة.
                </td>
              </tr>
            )}
            {table.getRowModel().rows.map(row => (
              <tr key={row.id} className="border-t border-line hover:bg-white/70">
                {row.getVisibleCells().map(cell => (
                  <td key={cell.id} className="px-3 py-2 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 border-t border-line px-3 py-2">
        <button
          type="button"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
          className="min-h-[36px] px-3 rounded-lg border border-line text-[11px] font-bold text-slate-700 disabled:opacity-40"
        >
          السابق
        </button>
        <span className="text-[11px] text-slate-600">
          صفحة {table.getState().pagination.pageIndex + 1} من {Math.max(table.getPageCount(), 1)}
        </span>
        <button
          type="button"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
          className="min-h-[36px] px-3 rounded-lg border border-line text-[11px] font-bold text-slate-700 disabled:opacity-40"
        >
          التالي
        </button>
      </div>
    </div>
  );
}
