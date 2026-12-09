'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'react-hot-toast';
import Link from 'next/link';
import { REPORT_REASONS } from '@/libs/reports';

interface Report {
  id: string;
  reason: string;
  details: string | null;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  created_at: string;
  reporter: {
    id: string;
    first_name: string;
    last_name: string;
  };
  reported: {
    id: string;
    first_name: string;
    last_name: string;
    is_banned: boolean;
  };
}

interface ReportsTabProps {
  readonly profile?: { is_admin: boolean | null } | null;
}

/**
 * Admin tab for managing user reports.
 * Displays a list of reports with actions to dismiss or resolve them (including banning users).
 */
export default function ReportsTab({ profile }: ReportsTabProps) {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile?.is_admin) return;

    const fetchReports = async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('reports')
        .select(
          `
          *,
          reporter:reporter_id(id, first_name, last_name),
          reported:reported_id(id, first_name, last_name, is_banned)
        `
        )
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching reports:', error);
        toast.error('Failed to load reports');
      } else {
        setReports(data as unknown as Report[]);
      }
      setLoading(false);
    };

    fetchReports();
  }, [profile]);

  const handleDismiss = async (reportId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('reports')
      .update({ status: 'dismissed' })
      .eq('id', reportId);

    if (error) {
      toast.error('Failed to dismiss report');
    } else {
      toast.success('Report dismissed');
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status: 'dismissed' } : r))
      );
    }
  };

  const handleBanUser = async (reportId: string, userId: string, userName: string) => {
    // Matches the database: a ban takes down active rides and blocks these writes, not sign-in.
    if (
      !confirm(
        `Ban ${userName}? Their active rides come down, and they can no longer post rides, message, book seats or leave reviews.`
      )
    )
      return;

    const supabase = createClient();

    const { error: banError } = await supabase
      .from('profiles')
      .update({ is_banned: true })
      .eq('id', userId);

    if (banError) {
      toast.error('Failed to ban user');
      console.error(banError);
      return;
    }

    const { error: reportError } = await supabase
      .from('reports')
      .update({ status: 'resolved' })
      .eq('id', reportId);

    if (reportError) {
      toast.error('User banned, but failed to update report status');
    } else {
      toast.success(`${userName} is banned and the report is resolved`);
      setReports((prev) =>
        prev.map((r) => {
          if (r.id === reportId) {
            return { ...r, status: 'resolved', reported: { ...r.reported, is_banned: true } };
          }
          if (r.reported.id === userId) {
            return { ...r, reported: { ...r.reported, is_banned: true } };
          }
          return r;
        })
      );
    }
  };

  const getStatusBadgeClasses = (status: Report['status']): string => {
    if (status === 'pending') {
      return 'bg-yellow-100 text-yellow-800';
    }
    if (status === 'resolved') {
      return 'bg-green-100 text-green-800';
    }
    return 'bg-gray-100 text-gray-800';
  };

  const name = (person?: { first_name: string; last_name: string } | null) =>
    `${person?.first_name ?? ''} ${person?.last_name ?? ''}`.trim() || 'Unknown member';

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
      </div>
    );
  }

  const pendingCount = reports.filter((report) => report.status === 'pending').length;

  // One card per report, so the reason, details and actions fit a phone screen.
  return (
    <section className="bg-white dark:bg-gray-800 rounded-xl shadow-sm overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-gray-200 dark:border-gray-700">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">User Reports</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {pendingCount === 1 ? '1 report needs review' : `${pendingCount} reports need review`}
        </p>
      </div>

      {reports.length === 0 ? (
        <p className="px-6 py-8 text-center text-gray-500">No reports yet.</p>
      ) : (
        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
          {reports.map((report) => (
            <li key={report.id} className="p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="font-semibold text-gray-900 dark:text-white">
                  {REPORT_REASONS[report.reason as keyof typeof REPORT_REASONS] ?? report.reason}
                </h3>
                <span
                  className={`inline-flex px-2 text-xs font-semibold leading-5 rounded-full ${getStatusBadgeClasses(
                    report.status
                  )}`}
                >
                  {report.status}
                </span>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {new Date(report.created_at).toLocaleDateString()}
                </span>
              </div>

              <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">
                <Link
                  href={`/profile/${report.reported?.id}`}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {name(report.reported)}
                </Link>
                {report.reported?.is_banned && (
                  <span className="ml-2 text-xs font-semibold text-red-700 dark:text-red-400">
                    Banned
                  </span>
                )}
                <span className="text-gray-500 dark:text-gray-400"> reported by </span>
                <Link
                  href={`/profile/${report.reporter?.id}`}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {name(report.reporter)}
                </Link>
              </p>

              <p className="mt-2 text-sm whitespace-pre-wrap wrap-break-word text-gray-600 dark:text-gray-300">
                {report.details?.trim() || 'No details given.'}
              </p>

              {report.status === 'pending' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleDismiss(report.id)}
                    className="min-h-11 rounded-lg border border-gray-300 dark:border-gray-600 px-4 text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700"
                  >
                    Dismiss
                  </button>
                  {!report.reported?.is_banned && (
                    <button
                      type="button"
                      onClick={() =>
                        handleBanUser(report.id, report.reported?.id, name(report.reported))
                      }
                      className="min-h-11 rounded-lg border border-red-300 dark:border-red-800 px-4 text-sm font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                    >
                      Ban {name(report.reported)}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
