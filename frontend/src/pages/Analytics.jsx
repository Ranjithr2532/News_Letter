import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
  Cell,
} from 'recharts';
import {
  IconChartBar,
  IconChartLine,
  IconChartArea,
  IconChartDonut,
  IconChartPie,
  IconAlignBoxLeftMiddle,
  IconArrowLeft,
  IconChevronRight,
  IconChevronDown,
  IconDownload,
  IconRotateClockwise,
  IconFilter,
  IconSettings,
  IconFolder,
  IconBuilding,
  IconCalendar,
  IconCalendarStats,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import api from '../api/api';
import { useUser } from '../context/UserContext';
import { useTheme } from '../context/ThemeContext';

const CHART_COLORS = [
  '#2563eb', // Royal Blue
  '#0d9488', // Teal
  '#6366f1', // Indigo
  '#d97706', // Amber
  '#059669', // Emerald
  '#8b5cf6', // Violet
  '#0284c7', // Sky Blue
  '#e11d48', // Rose
  '#14b8a6', // Aqua
  '#4f46e5', // Deep Indigo
  '#ea580c', // Orange
  '#10b981', // Green
];

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const ACRONYMS = { CMTI: 'CMTI', MOU: 'MoU', 'R&D': 'R&D', CNC: 'CNC', PLC: 'PLC', AI: 'AI', IIOT: 'IIoT', IOT: 'IoT' };
const MINOR_WORDS = new Set(['at', 'of', 'to', 'for', 'in', 'on', 'and', 'the', 'by']);

const categoryKey = (name) =>
  String(name || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\w\s]|_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const formatCategoryTitle = (raw) => {
  const clean = String(raw || '').replace(/CONTRIIBUTORY/gi, 'Contributory').trim();
  if (!clean) return '';
  return clean
    .split(/\s+/)
    .map((word, idx, arr) => {
      const upper = word.toUpperCase();
      if (ACRONYMS[upper]) return ACRONYMS[upper];
      if (word === '/' || word === '-') return word;
      const lower = word.toLowerCase();
      if (idx > 0 && arr[idx - 1] !== '/' && MINOR_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
};

const fmtShortCat = (v, max = 30) => {
  const s = formatCategoryTitle(v);
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const wrapLabelLines = (text, maxChars, maxLines = 3) => {
  const words = formatCategoryTitle(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  const usedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(usedWords).join(' ');
  if (remaining) {
    if (remaining.length <= maxChars) {
      lines.push(remaining);
    } else {
      const cut = remaining.slice(0, maxChars - 1);
      const lastSpace = cut.lastIndexOf(' ');
      lines.push(`${(lastSpace > maxChars * 0.5 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`);
    }
  }
  return lines.slice(0, maxLines);
};

// Lightweight offline-safe Multi-Select Checkbox Dropdown
const MultiSelectDropdown = ({
  id,
  options,
  selected,
  onChange,
  placeholder,
  pluralLabel,
  searchable = false,
  formatLabel = (v) => v,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'object' ? opt : { value: String(opt), label: formatLabel(opt) }
      ),
    [options, formatLabel]
  );

  const visibleOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter((o) => o.label.toLowerCase().includes(q));
  }, [normalizedOptions, query]);

  const toggleValue = (val) => {
    if (selected.includes(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const triggerText = useMemo(() => {
    if (selected.length === 0) return placeholder;
    if (selected.length === 1) {
      const found = normalizedOptions.find((o) => o.value === selected[0]);
      return found ? found.label : selected[0];
    }
    if (selected.length === 2) {
      const labels = selected.map((v) => {
        const found = normalizedOptions.find((o) => o.value === v);
        return found ? found.label : v;
      });
      const joined = labels.join(', ');
      if (joined.length <= 22) return joined;
    }
    return `${selected.length} ${pluralLabel} selected`;
  }, [selected, normalizedOptions, placeholder, pluralLabel]);

  return (
    <div className="analytics-ms-wrap" ref={wrapRef}>
      <button
        id={id}
        type="button"
        className={`analytics-ms-trigger${open ? ' open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="analytics-ms-text">{triggerText}</span>
        <IconChevronDown size={15} style={{ flexShrink: 0, opacity: 0.65 }} />
      </button>

      {open && (
        <div className="analytics-ms-menu" role="listbox" aria-multiselectable="true">
          {searchable && (
            <input
              type="text"
              className="analytics-ms-search"
              placeholder={`Search ${pluralLabel}...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          )}
          <div className="analytics-ms-actions">
            <button
              type="button"
              className="analytics-ms-action-btn"
              onClick={() => onChange(normalizedOptions.map((o) => o.value))}
            >
              Select All
            </button>
            <button
              type="button"
              className="analytics-ms-action-btn"
              onClick={() => onChange([])}
            >
              Clear
            </button>
          </div>
          <div className="analytics-ms-list">
            {visibleOptions.length === 0 ? (
              <div style={{ padding: '10px', fontSize: '0.76rem', color: '#94a3b8', textAlign: 'center' }}>
                No matches
              </div>
            ) : (
              visibleOptions.map((opt) => {
                const checked = selected.includes(opt.value);
                return (
                  <label key={opt.value} className="analytics-ms-option">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleValue(opt.value)}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{opt.label}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const Analytics = () => {
  const { user } = useUser();
  const { isDarkMode } = useTheme();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scopeInfo, setScopeInfo] = useState({
    scope_role: 'department',
    scope_center: null,
    scope_group: null,
  });
  const [allCategories, setAllCategories] = useState([]);
  const [scopeDepartments, setScopeDepartments] = useState([]);
  const [records, setRecords] = useState([]);

  // Multi-select filter state (empty array = ALL; clicking bars only filters/drills — NEVER downloads)
  const [selectedYears, setSelectedYears] = useState([]); // e.g. ['2025', '2026']
  const [selectedMonths, setSelectedMonths] = useState([]); // e.g. ['1', '5', '12']
  const [selectedCategories, setSelectedCategories] = useState([]); // e.g. ['TRAINING INITIATIVES', 'PUBLICATION']
  const [selectedCenter, setSelectedCenter] = useState('all');
  const [selectedDept, setSelectedDept] = useState('all');

  const [activeView, setActiveView] = useState('categories'); // default Category-Wise
  const [chartType, setChartType] = useState('horizontal'); // readable default for categories

  // Customizable Category KPI cards — synced to PostgreSQL (user_kpi_cards) per user
  const [kpiPrefs, setKpiPrefs] = useState({ mode: 'default', categories: [] }); // { mode: 'default' | 'custom', categories: string[] (normalized keys) }
  const saveTimerRef = useRef(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeQuery, setCustomizeQuery] = useState('');
  const customizeRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadPrefs = async () => {
      try {
        const res = await api.get('/users/me/analytics-kpis');
        if (!active) return;
        const data = res.data || {};
        if (data.mode === 'custom' && Array.isArray(data.categories)) {
          setKpiPrefs({ mode: 'custom', categories: data.categories.map(categoryKey).filter(Boolean) });
        } else {
          setKpiPrefs({ mode: 'default', categories: [] });
        }
      } catch (err) {
        console.error('Failed to load KPI preferences:', err);
        if (active) setKpiPrefs({ mode: 'default', categories: [] });
      }
    };
    if (user) {
      loadPrefs();
    }
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [user]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (customizeRef.current && !customizeRef.current.contains(e.target)) {
        setCustomizeOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setCustomizeOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const saveCustomKpiKeys = (keys) => {
    const deduped = Array.from(new Set(keys.map(categoryKey).filter(Boolean)));
    setKpiPrefs({ mode: 'custom', categories: deduped });
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      api.put('/users/me/analytics-kpis', { categories: deduped }).catch((err) => {
        console.error('Failed to save KPI preferences:', err);
      });
    }, 350);
  };

  const resetKpiPrefsToDefault = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setKpiPrefs({ mode: 'default', categories: [] });
    api.delete('/users/me/analytics-kpis').catch((err) => {
      console.error('Failed to reset KPI preferences:', err);
    });
  };

  const [downloadNotice, setDownloadNotice] = useState('');

  useEffect(() => {
    const fetchAnalytics = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get('/periods/analytics/summary');
        const data = res.data || {};
        setScopeInfo({
          scope_role: data.scope_role || 'department',
          scope_center: data.scope_center || null,
          scope_group: data.scope_group || null,
        });
        setRecords(Array.isArray(data.records) ? data.records : []);
        setAllCategories(Array.isArray(data.all_categories) ? data.all_categories : []);
        setScopeDepartments(Array.isArray(data.scope_departments) ? data.scope_departments : []);
        setSelectedYears([]);
        setSelectedMonths([]);
        setSelectedCategories([]);
        setActiveView('categories');
      } catch (err) {
        console.error('Failed to load analytics:', err);
        setError(err.response?.data?.detail || 'Failed to load analytics data.');
      } finally {
        setLoading(false);
      }
    };
    if (user) {
      fetchAnalytics();
    }
  }, [user]);

  const availableYears = useMemo(() => {
    const set = new Set();
    records.forEach((r) => {
      if (r.year) set.add(String(r.year));
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [records]);

  const availableCenters = useMemo(() => {
    const set = new Set();
    records.forEach((r) => {
      if (r.center) set.add(r.center);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const availableDepartments = useMemo(() => {
    if (selectedCenter !== 'all') {
      const inCenter = new Set();
      records.forEach((r) => {
        if (r.center === selectedCenter && r.dept) inCenter.add(r.dept);
      });
      return Array.from(inCenter).sort((a, b) => a.localeCompare(b));
    }
    const set = new Set(scopeDepartments);
    records.forEach((r) => {
      if (r.dept) set.add(r.dept);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopeDepartments, records, selectedCenter]);

  const categoryList = useMemo(() => {
    const map = new Map();
    allCategories.forEach((c) => {
      const k = c.trim().toUpperCase();
      if (k && !map.has(k)) map.set(k, c.trim());
    });
    records.forEach((r) => {
      const k = (r.category || '').trim().toUpperCase();
      if (k && !map.has(k)) map.set(k, r.category.trim());
    });
    return Array.from(map.values());
  }, [allCategories, records]);

  const monthOptions = useMemo(
    () => MONTH_NAMES.map((name, idx) => ({ value: String(idx + 1), label: name })),
    []
  );

  const selectedCatUpperSet = useMemo(
    () => new Set(selectedCategories.map((c) => c.trim().toUpperCase())),
    [selectedCategories]
  );

  const matchesYear = (r) => selectedYears.length === 0 || selectedYears.includes(String(r.year));
  const matchesMonth = (r) => selectedMonths.length === 0 || selectedMonths.includes(String(r.month_num));
  const matchesCenter = (r) => selectedCenter === 'all' || r.center === selectedCenter;
  const matchesDept = (r) => selectedDept === 'all' || r.dept === selectedDept;
  const matchesCategory = (r) =>
    selectedCatUpperSet.size === 0 || selectedCatUpperSet.has((r.category || '').trim().toUpperCase());

  // Fully filtered records (used for header entry badge, Editor/CH KPIs, and Download .docx)
  const filteredRecords = useMemo(
    () => records.filter((r) => matchesYear(r) && matchesMonth(r) && matchesCenter(r) && matchesDept(r) && matchesCategory(r)),
    [records, selectedYears, selectedMonths, selectedCenter, selectedDept, selectedCatUpperSet]
  );

  // KPIs (Editor/CH cards + Department badge)
  const kpis = useMemo(() => {
    let entries = 0;
    const activeDeptsSet = new Set();
    filteredRecords.forEach((r) => {
      const cnt = r.entries || 0;
      entries += cnt;
      if (cnt > 0 && r.dept) activeDeptsSet.add(r.dept.trim().toUpperCase());
    });
    const totalDepts = availableDepartments.length;
    const activeDepts = activeDeptsSet.size;
    return {
      entries,
      activeDepts,
      pendingDepts: Math.max(0, totalDepts - activeDepts),
      totalDepts,
    };
  }, [filteredRecords, availableDepartments.length]);

  // Year-Wise chart data (respects Months, Centre, Dept, Categories; shows selected years clearly)
  const yearChartData = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!matchesMonth(r) || !matchesCenter(r) || !matchesDept(r) || !matchesCategory(r)) return;
      const yr = String(r.year);
      if (!map.has(yr)) map.set(yr, { label: yr, fullLabel: yr, entries: 0 });
      map.get(yr).entries += r.entries || 0;
    });
    const all = Array.from(map.values()).sort((a, b) => Number(a.label) - Number(b.label));
    if (selectedYears.length > 0) {
      return all.filter((d) => selectedYears.includes(d.label));
    }
    return all;
  }, [records, selectedYears, selectedMonths, selectedCenter, selectedDept, selectedCatUpperSet]);

  // Monthly Trend chart data (respects Years, Months, Centre, Dept, Categories)
  const monthChartData = useMemo(() => {
    const list = MONTH_SHORT.map((s, idx) => ({
      label: s,
      fullLabel: MONTH_NAMES[idx],
      monthNum: idx + 1,
      entries: 0,
    }));
    records.forEach((r) => {
      if (!matchesYear(r) || !matchesCenter(r) || !matchesDept(r) || !matchesCategory(r)) return;
      const idx = (r.month_num || 1) - 1;
      if (list[idx]) list[idx].entries += r.entries || 0;
    });
    if (selectedMonths.length > 0) {
      return list.filter((d) => selectedMonths.includes(String(d.monthNum)));
    }
    return list;
  }, [records, selectedYears, selectedMonths, selectedCenter, selectedDept, selectedCatUpperSet]);

  // Centres drill-down chart data (Editor with multiple centres)
  const centreChartData = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!matchesYear(r) || !matchesMonth(r) || !matchesCategory(r)) return;
      const cnt = r.entries || 0;
      if (cnt <= 0) return;
      const name = r.center || 'Main';
      if (!map.has(name)) map.set(name, { label: name, fullLabel: name, entries: 0 });
      map.get(name).entries += cnt;
    });
    return Array.from(map.values()).sort((a, b) => b.entries - a.entries || a.label.localeCompare(b.label));
  }, [records, selectedYears, selectedMonths, selectedCatUpperSet]);

  // Departments drill-down chart data (Editor & CH)
  const departmentDrillData = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!matchesYear(r) || !matchesMonth(r) || !matchesCenter(r) || !matchesCategory(r)) return;
      const cnt = r.entries || 0;
      if (cnt <= 0) return;
      const name = r.dept || 'General';
      if (!map.has(name)) map.set(name, { label: name, fullLabel: name, entries: 0 });
      map.get(name).entries += cnt;
    });
    return Array.from(map.values()).sort((a, b) => b.entries - a.entries || a.label.localeCompare(b.label));
  }, [records, selectedYears, selectedMonths, selectedCenter, selectedCatUpperSet]);

  // Categories present (entries > 0) respecting Years, Months, Centre, Dept, and selected Categories
  const categoryPresentChartData = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!matchesYear(r) || !matchesMonth(r) || !matchesCenter(r) || !matchesDept(r) || !matchesCategory(r)) return;
      const cnt = r.entries || 0;
      if (cnt <= 0) return;
      const raw = (r.category || 'Other Activities').trim();
      const key = raw.toUpperCase();
      if (!map.has(key)) map.set(key, { label: raw, fullLabel: formatCategoryTitle(raw), entries: 0 });
      map.get(key).entries += cnt;
    });
    return Array.from(map.values()).sort((a, b) => b.entries - a.entries || a.label.localeCompare(b.label));
  }, [records, selectedYears, selectedMonths, selectedCenter, selectedDept, selectedCatUpperSet]);

  // Map normalized category_key -> canonical display name from active categories
  const categoryNameByKey = useMemo(() => {
    const map = new Map();
    categoryList.forEach((cat) => {
      const k = categoryKey(cat);
      if (k && !map.has(k)) map.set(k, cat);
    });
    return map;
  }, [categoryList]);

  // Category counts keyed by normalized category_key (collapses duplicates / '&' vs 'and' / casing)
  const categoryTotalsMap = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!matchesYear(r) || !matchesMonth(r) || !matchesCenter(r) || !matchesDept(r)) return;
      const cnt = r.entries || 0;
      if (cnt <= 0) return;
      const raw = (r.category || 'Other Activities').trim();
      const key = categoryKey(raw);
      const canonical = categoryNameByKey.get(key) || raw;
      const prev = map.get(key) || { key, name: canonical, count: 0 };
      prev.count += cnt;
      map.set(key, prev);
    });
    return map;
  }, [records, selectedYears, selectedMonths, selectedCenter, selectedDept, categoryNameByKey]);

  // Default top 6 category keys by entry count (fills from categoryList if fewer than 6 have entries)
  const defaultTopKeys = useMemo(() => {
    const sorted = Array.from(categoryTotalsMap.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .map((item) => item.key);
    const seen = new Set(sorted);
    for (const cat of categoryList) {
      if (sorted.length >= 6) break;
      const k = categoryKey(cat);
      if (k && !seen.has(k)) {
        seen.add(k);
        sorted.push(k);
      }
    }
    return sorted.slice(0, 6);
  }, [categoryTotalsMap, categoryList]);

  // Effective pinned keys — for custom mode, skip deleted/disabled keys no longer in categoryNameByKey
  const effectivePinnedKeys = useMemo(() => {
    if (kpiPrefs.mode === 'custom') {
      return kpiPrefs.categories.filter((k) => categoryNameByKey.has(k));
    }
    return defaultTopKeys;
  }, [kpiPrefs, categoryNameByKey, defaultTopKeys]);

  const pinnedKpiCards = useMemo(() => {
    return effectivePinnedKeys.map((k) => {
      const found = categoryTotalsMap.get(k);
      const label = categoryNameByKey.get(k) || (found ? found.name : k);
      return {
        key: k,
        label,
        count: found ? found.count : 0,
      };
    });
  }, [effectivePinnedKeys, categoryTotalsMap, categoryNameByKey]);

  const togglePinnedCategory = (catName) => {
    const key = categoryKey(catName);
    const current = kpiPrefs.mode === 'custom'
      ? kpiPrefs.categories.filter((k) => categoryNameByKey.has(k))
      : defaultTopKeys;
    if (current.includes(key)) {
      saveCustomKpiKeys(current.filter((k) => k !== key));
    } else {
      saveCustomKpiKeys([...current, key]);
    }
  };

  const handleReset = () => {
    setSelectedYears([]);
    setSelectedMonths([]);
    setSelectedCategories([]);
    setSelectedCenter('all');
    setSelectedDept('all');
    setActiveView('categories');
  };

  const activeFilterCount =
    selectedYears.length +
    selectedMonths.length +
    selectedCategories.length +
    (selectedCenter !== 'all' ? 1 : 0) +
    (selectedDept !== 'all' ? 1 : 0);

  const hasActiveFilters = activeFilterCount > 0;

  // Explicit download ONLY when user clicks "Download .docx" or "Download PDF"
  const [downloadingFormat, setDownloadingFormat] = useState(null); // null | 'docx' | 'pdf'
  const handleDownload = async (format = 'docx') => {
    if (downloadingFormat || kpis.entries === 0) return;
    setDownloadingFormat(format);
    setDownloadNotice('');
    try {
      const params = new URLSearchParams();
      if (selectedYears.length === 1) {
        params.set('year', selectedYears[0]);
      } else if (selectedYears.length > 1) {
        params.set('years', [...selectedYears].sort((a, b) => Number(a) - Number(b)).join(','));
      } else {
        params.set('all_years', 'true');
      }

      if (selectedMonths.length === 1) {
        params.set('month', selectedMonths[0]);
      } else if (selectedMonths.length > 1) {
        params.set('months', [...selectedMonths].sort((a, b) => Number(a) - Number(b)).join(','));
      }

      if (scopeInfo.scope_role === 'ch' && scopeInfo.scope_center) {
        params.set('center', scopeInfo.scope_center);
      } else if (selectedCenter !== 'all') {
        params.set('center', selectedCenter);
      }

      if (scopeInfo.scope_role === 'department' && scopeInfo.scope_group) {
        params.set('group_name', scopeInfo.scope_group);
      } else if (selectedDept !== 'all') {
        params.set('group_name', selectedDept);
      }

      if (selectedCategories.length === 1) {
        params.set('category', selectedCategories[0]);
      } else if (selectedCategories.length > 1) {
        selectedCategories.forEach((cat) => params.append('category_in', cat));
      }

      const isPdf = format === 'pdf';
      const endpoint = isPdf ? 'generate-combined-pdf' : 'generate-combined-docx';
      const mimeType = isPdf
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const ext = isPdf ? 'pdf' : 'docx';

      const url = `/periods/center/${endpoint}?${params.toString()}`;
      const response = await api.get(url, { responseType: 'blob' });

      const blob = new Blob([response.data], { type: mimeType });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;

      const parts = [
        selectedYears.length > 0 ? [...selectedYears].sort().join('-') : 'AllYears',
        selectedCenter !== 'all' ? selectedCenter : (scopeInfo.scope_center || null),
        selectedDept !== 'all' ? selectedDept : (scopeInfo.scope_group || null),
        selectedMonths.length > 0
          ? [...selectedMonths].sort((a, b) => Number(a) - Number(b)).map((m) => MONTH_SHORT[Number(m) - 1]).join('-')
          : null,
        selectedCategories.length === 1
          ? selectedCategories[0]
          : selectedCategories.length > 1
            ? `${selectedCategories.length}Categories`
            : null,
      ].filter(Boolean);
      const safeName = parts.join('_').replace(/[/\\?%*:|"<> ]+/g, '_') || 'CMTI_Analytics';
      link.setAttribute('download', `Newsletter_${safeName}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);

      setDownloadNotice(`Downloaded Newsletter_${safeName}.${ext}`);
      setTimeout(() => setDownloadNotice(''), 3500);
    } catch (err) {
      let msg = 'No matching entries found to download for this selection.';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed.detail) msg = parsed.detail;
        } catch {
          // keep default
        }
      } else if (err.response?.data?.detail) {
        msg = err.response.data.detail;
      }
      alert(msg);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const scopeBadgeText =
    scopeInfo.scope_role === 'editor'
      ? 'All CMTI'
      : scopeInfo.scope_role === 'ch'
        ? `Centre: ${scopeInfo.scope_center || 'Assigned'}`
        : `Department: ${scopeInfo.scope_group || 'Assigned'}`;

  const cardBorder = isDarkMode ? '#1f2937' : '#cbd5e1';
  const surfaceBg = isDarkMode ? '#0f172a' : '#f1f5f9';
  const textPrimary = isDarkMode ? '#f8fafc' : '#0f172a';
  const textMuted = isDarkMode ? '#94a3b8' : '#475569';
  const gridStroke = isDarkMode ? '#1e293b' : '#cbd5e1';
  const barTrackFill = isDarkMode ? 'rgba(255,255,255,0.04)' : '#eef2f6';
  const subtleCursor = { fill: isDarkMode ? 'rgba(148,163,184,0.07)' : 'rgba(37,99,235,0.05)' };

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload || !payload.length) return null;
    const item = payload[0]?.payload;
    const isDeptRoleLocal = scopeInfo.scope_role === 'department';
    const isEditorLocal = scopeInfo.scope_role === 'editor';
    const hasMultiCentres = availableCenters.length > 1;
    const hintText =
      activeView === 'yearly'
        ? (isDeptRoleLocal
          ? 'Click to view months'
          : isEditorLocal && hasMultiCentres
            ? 'Click to view centres'
            : 'Click to view departments')
        : activeView === 'centres'
          ? 'Click to view departments'
          : activeView === 'departments'
            ? 'Click to view months'
            : activeView === 'monthly'
              ? 'Click to view categories in this month'
              : 'Click to isolate this category';
    return (
      <div
        style={{
          backgroundColor: '#0f172a',
          color: '#f8fafc',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: '10px',
          padding: '9px 13px',
          fontSize: '0.8rem',
          boxShadow: '0 10px 24px rgba(2,6,23,0.28)',
        }}
      >
        <div style={{ fontWeight: '700', marginBottom: '3px', color: '#ffffff' }}>
          {item?.fullLabel || item?.label || label}
        </div>
        <div style={{ color: '#e2e8f0' }}>
          Entries: <strong style={{ color: '#ffffff' }}>{item?.entries ?? 0}</strong>
        </div>
        <div style={{ marginTop: '4px', fontSize: '0.69rem', color: '#94a3b8' }}>
          {hintText}
        </div>
      </div>
    );
  };

  const chipStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '3px 10px',
    borderRadius: '999px',
    border: '1px solid #bfdbfe',
    backgroundColor: isDarkMode ? 'rgba(37,99,235,0.2)' : '#eff6ff',
    color: isDarkMode ? '#93c5fd' : '#1d4ed8',
    fontWeight: 700,
    cursor: 'pointer',
  };

  return (
    <div className="periods-page analytics-full-width" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Clean Borderless Title Row (No Total Entries badge) */}
      <div className="analytics-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span className="analytics-hero-icon">
            <IconChartBar size={20} stroke={2} />
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 className="analytics-hero-title">Newsletter Analytics</h2>
            <span className="analytics-scope-pill">{scopeBadgeText}</span>
          </div>
        </div>
      </div>

      {/* 1. Customizable Category KPI Cards FIRST */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="analytics-pinned-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: isDarkMode ? '#cbd5e1' : '#334155' }}>
              Category Highlights
            </span>
            <span style={{ fontSize: '0.74rem', color: textMuted }}>
              Click a card to filter • {effectivePinnedKeys.length} selected
            </span>
          </div>

          <div className="analytics-customize-wrap" ref={customizeRef}>
            <button
              type="button"
              className="analytics-customize-btn"
              onClick={() => setCustomizeOpen((prev) => !prev)}
            >
              <IconSettings size={15} stroke={1.9} />
              <span>Customize KPIs</span>
            </button>

            {customizeOpen && (
              <div className="analytics-customize-menu">
                <input
                  type="text"
                  className="analytics-ms-search"
                  placeholder="Search categories..."
                  value={customizeQuery}
                  onChange={(e) => setCustomizeQuery(e.target.value)}
                  autoFocus
                />
                <div className="analytics-ms-actions">
                  <span style={{ color: textMuted, fontWeight: 600 }}>
                    {effectivePinnedKeys.length} selected
                  </span>
                  <div style={{ display: 'inline-flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="analytics-ms-action-btn"
                      onClick={() => saveCustomKpiKeys(categoryList.map(categoryKey))}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      className="analytics-ms-action-btn"
                      onClick={resetKpiPrefsToDefault}
                    >
                      Top 6
                    </button>
                    <button
                      type="button"
                      className="analytics-ms-action-btn"
                      onClick={() => saveCustomKpiKeys([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="analytics-ms-list">
                  {categoryList
                    .filter((cat) => formatCategoryTitle(cat).toLowerCase().includes(customizeQuery.trim().toLowerCase()))
                    .map((cat) => {
                      const key = categoryKey(cat);
                      const isPinned = effectivePinnedKeys.includes(key);
                      return (
                        <label
                          key={cat}
                          className="analytics-ms-option"
                          style={{ cursor: 'pointer' }}
                        >
                          <input
                            type="checkbox"
                            checked={isPinned}
                            onChange={() => togglePinnedCategory(cat)}
                          />
                          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {formatCategoryTitle(cat)}
                          </span>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: textMuted, fontVariantNumeric: 'tabular-nums' }}>
                            {categoryTotalsMap.get(key)?.count || 0}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>

        {pinnedKpiCards.length === 0 ? (
          <div
            style={{
              background: isDarkMode ? '#111827' : '#ffffff',
              border: `1px dashed ${isDarkMode ? '#334155' : '#94a3b8'}`,
              borderRadius: '12px',
              padding: '16px 20px',
              fontSize: '0.82rem',
              color: textMuted,
              textAlign: 'center',
            }}
          >
            No category KPIs pinned — click <strong>Customize KPIs</strong> to select categories.
          </div>
        ) : (
          <div className="analytics-pinned-grid">
            {pinnedKpiCards.map((card, idx) => {
              const isSelected = selectedCatUpperSet.has(card.label.trim().toUpperCase());
              const accent = CHART_COLORS[idx % CHART_COLORS.length];
              return (
                <button
                  key={card.label}
                  type="button"
                  className={`analytics-cat-kpi${isSelected ? ' active' : ''}`}
                  style={{ '--kpi-accent': accent }}
                  onClick={() => {
                    const upper = card.label.trim().toUpperCase();
                    if (selectedCatUpperSet.has(upper)) {
                      setSelectedCategories((prev) => prev.filter((c) => c.trim().toUpperCase() !== upper));
                    } else {
                      setSelectedCategories((prev) => [...prev, card.label]);
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', width: '100%' }}>
                    <div className="analytics-cat-kpi-name">{formatCategoryTitle(card.label)}</div>
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '999px',
                        backgroundColor: accent,
                        marginTop: '3px',
                        flexShrink: 0,
                        boxShadow: `0 0 0 3px ${accent}22`,
                      }}
                    />
                  </div>
                  <div className="analytics-cat-kpi-val">{loading ? '—' : card.count}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Sleek Single-Row Filter & Download Bar */}
      <div className="analytics-filter-bar">
        <div className="analytics-filter-controls">
          <div className="analytics-filter-badge">
            <IconFilter size={14} stroke={2.2} />
            <span>Filters{hasActiveFilters ? ` (${activeFilterCount})` : ''}</span>
          </div>

          <div className="analytics-filter-item">
            <label className="analytics-filter-label" htmlFor="filter-years">Years</label>
            <MultiSelectDropdown
              id="filter-years"
              options={availableYears}
              selected={selectedYears}
              onChange={setSelectedYears}
              placeholder="All Years"
              pluralLabel="years"
            />
          </div>

          <div className="analytics-filter-item">
            <label className="analytics-filter-label" htmlFor="filter-months">Months</label>
            <MultiSelectDropdown
              id="filter-months"
              options={monthOptions}
              selected={selectedMonths}
              onChange={setSelectedMonths}
              placeholder="All Months"
              pluralLabel="months"
            />
          </div>

          {scopeInfo.scope_role === 'editor' && (
            <div className="analytics-filter-item">
              <label className="analytics-filter-label" htmlFor="filter-centre">Centre</label>
              <select
                id="filter-centre"
                className="analytics-select"
                style={{ height: '34px', backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc', borderColor: isDarkMode ? '#334155' : '#cbd5e1' }}
                value={selectedCenter}
                onChange={(e) => {
                  setSelectedCenter(e.target.value);
                  setSelectedDept('all');
                }}
              >
                <option value="all">All Centres</option>
                {availableCenters.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          {(scopeInfo.scope_role === 'editor' || scopeInfo.scope_role === 'ch') && (
            <div className="analytics-filter-item">
              <label className="analytics-filter-label" htmlFor="filter-dept">Department</label>
              <select
                id="filter-dept"
                className="analytics-select"
                style={{ height: '34px', backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc', borderColor: isDarkMode ? '#334155' : '#cbd5e1' }}
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
              >
                <option value="all">All Departments</option>
                {availableDepartments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          )}

          <div className="analytics-filter-item" style={{ maxWidth: '280px' }}>
            <label className="analytics-filter-label" htmlFor="filter-categories">Categories</label>
            <MultiSelectDropdown
              id="filter-categories"
              options={categoryList}
              selected={selectedCategories}
              onChange={setSelectedCategories}
              placeholder="All Categories"
              pluralLabel="categories"
              searchable
              formatLabel={formatCategoryTitle}
            />
          </div>
        </div>

        <div className="analytics-filter-actions">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                height: '34px',
                padding: '0 12px',
                borderRadius: '8px',
                border: `1px solid ${isDarkMode ? '#334155' : '#b8c6d9'}`,
                backgroundColor: isDarkMode ? '#1e293b' : '#f8fafc',
                color: textPrimary,
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconRotateClockwise size={14} />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            className="analytics-dl-btn"
            style={{
              height: '34px',
              padding: '0 14px',
              background: 'linear-gradient(135deg, #2563eb 0%, #1e3a8a 100%)',
              boxShadow: '0 4px 12px rgba(29, 78, 216, 0.28)',
            }}
            onClick={() => handleDownload('docx')}
            disabled={Boolean(downloadingFormat) || loading || kpis.entries === 0}
          >
            {downloadingFormat === 'docx' ? <IconLoader2 size={15} className="animate-spin" /> : <IconDownload size={15} />}
            <span>{downloadingFormat === 'docx' ? 'Downloading...' : 'Word (.docx)'}</span>
          </button>

          <button
            type="button"
            className="analytics-dl-btn"
            style={{
              height: '34px',
              padding: '0 14px',
              background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
              boxShadow: '0 4px 12px rgba(185, 28, 28, 0.28)',
            }}
            onClick={() => handleDownload('pdf')}
            disabled={Boolean(downloadingFormat) || loading || kpis.entries === 0}
          >
            {downloadingFormat === 'pdf' ? <IconLoader2 size={15} className="animate-spin" /> : <IconDownload size={15} />}
            <span>{downloadingFormat === 'pdf' ? 'Generating...' : 'PDF (.pdf)'}</span>
          </button>
        </div>
      </div>

      {/* Removable Active Filter Chips */}
      {hasActiveFilters && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '0.78rem' }}>
          <span style={{ color: textMuted, fontWeight: 600 }}>Active:</span>
          {selectedYears.map((yr) => (
            <button
              key={`yr-${yr}`}
              type="button"
              style={chipStyle}
              onClick={() => setSelectedYears((prev) => prev.filter((x) => x !== yr))}
            >
              Year: {yr} <IconX size={12} />
            </button>
          ))}
          {selectedMonths.map((mo) => (
            <button
              key={`mo-${mo}`}
              type="button"
              style={chipStyle}
              onClick={() => setSelectedMonths((prev) => prev.filter((x) => x !== mo))}
            >
              Month: {MONTH_SHORT[Number(mo) - 1]} <IconX size={12} />
            </button>
          ))}
          {selectedCenter !== 'all' && (
            <button
              type="button"
              style={chipStyle}
              onClick={() => { setSelectedCenter('all'); setSelectedDept('all'); }}
            >
              Centre: {selectedCenter} <IconX size={12} />
            </button>
          )}
          {selectedDept !== 'all' && (
            <button
              type="button"
              style={chipStyle}
              onClick={() => setSelectedDept('all')}
            >
              Dept: {selectedDept} <IconX size={12} />
            </button>
          )}
          {selectedCategories.map((cat) => (
            <button
              key={`cat-${cat}`}
              type="button"
              style={chipStyle}
              onClick={() => setSelectedCategories((prev) => prev.filter((x) => x !== cat))}
            >
              {formatCategoryTitle(cat)} <IconX size={12} />
            </button>
          ))}
        </div>
      )}

      {downloadNotice && (
        <div style={{ padding: '8px 14px', borderRadius: '8px', backgroundColor: isDarkMode ? 'rgba(5,150,105,0.18)' : '#ecfdf5', border: '1px solid #10b981', color: isDarkMode ? '#6ee7b7' : '#065f46', fontSize: '0.82rem', fontWeight: 600 }}>
          ✓ {downloadNotice}
        </div>
      )}

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.84rem', fontWeight: 600 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="analytics-card" style={{ padding: '100px 20px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', color: textMuted }}>
          <IconLoader2 size={22} className="animate-spin" />
          <span>Loading analytics...</span>
        </div>
      ) : (
        (() => {
          const isDeptRole = scopeInfo.scope_role === 'department';
          const isEditor = scopeInfo.scope_role === 'editor';
          const showCentresStep = isEditor && availableCenters.length > 1;

          const isYearly = activeView === 'yearly';
          const isCentres = activeView === 'centres' && showCentresStep;
          const isDepartments = activeView === 'departments' && !isDeptRole;
          const isMonthly = activeView === 'monthly';
          const isCategories = activeView === 'categories';

          const activeData = isYearly
            ? yearChartData
            : isCentres
              ? centreChartData
              : isDepartments
                ? departmentDrillData
                : isMonthly
                  ? monthChartData
                  : categoryPresentChartData;

          const activeTotal = activeData.reduce((sum, d) => sum + (d.entries || 0), 0);

          const suffixParts = [];
          if (selectedCenter !== 'all' && showCentresStep) suffixParts.push(selectedCenter);
          if (selectedDept !== 'all' && !isDeptRole) suffixParts.push(selectedDept);
          if (selectedYears.length > 0) suffixParts.push(selectedYears.join(', '));
          if (selectedMonths.length > 0 && isCategories) {
            suffixParts.push(selectedMonths.map((m) => MONTH_SHORT[Number(m) - 1]).join(', '));
          }
          const suffix = suffixParts.length ? ` — ${suffixParts.join(' • ')}` : '';

          const activeTitle = isYearly
            ? 'Year-Wise Submissions'
            : isCentres
              ? `Centres${suffix}`
              : isDepartments
                ? `Departments${suffix}`
                : isMonthly
                  ? `Monthly Trend${suffix || ' — All Years'}`
                  : `Categories Present${suffix}`;

          const activeSub = isYearly
            ? (isDeptRole
              ? 'Click a year to open its monthly trend'
              : showCentresStep
                ? 'Click a year to drill into centres'
                : 'Click a year to drill into departments')
            : isCentres
              ? 'Click a centre to see its departments'
              : isDepartments
                ? 'Click a department to see its monthly trend'
                : isMonthly
                  ? 'Click any month to see the categories present there'
                  : 'Categories with entries in this selection • Click a bar to isolate or use Filters to combine';

          const handleItemClick = (item) => {
            if (!item) return;
            if (isYearly && item.label) {
              setSelectedYears([item.label]);
              setSelectedMonths([]);
              setSelectedCategories([]);
              if (isDeptRole) {
                setActiveView('monthly');
              } else if (showCentresStep) {
                setSelectedCenter('all');
                setSelectedDept('all');
                setActiveView('centres');
              } else {
                setSelectedDept('all');
                setActiveView('departments');
              }
            } else if (isCentres && item.label) {
              setSelectedCenter(item.label);
              setSelectedDept('all');
              setSelectedMonths([]);
              setSelectedCategories([]);
              setActiveView('departments');
            } else if (isDepartments && item.label) {
              setSelectedDept(item.label);
              setSelectedMonths([]);
              setSelectedCategories([]);
              setActiveView('monthly');
            } else if (isMonthly && item.monthNum) {
              setSelectedMonths([String(item.monthNum)]);
              setSelectedCategories([]);
              setActiveView('categories');
            } else if (isCategories && item.label) {
              setSelectedCategories((prev) =>
                prev.length === 1 && prev[0] === item.label ? [] : [item.label]
              );
            }
          };

          const handleBack = () => {
            if (isCategories) {
              setSelectedCategories([]);
              setSelectedMonths([]);
              setActiveView('monthly');
            } else if (isMonthly) {
              setSelectedMonths([]);
              setSelectedCategories([]);
              if (isDeptRole) {
                setSelectedYears([]);
                setActiveView('yearly');
              } else {
                setSelectedDept('all');
                setActiveView('departments');
              }
            } else if (isDepartments) {
              setSelectedDept('all');
              setSelectedMonths([]);
              setSelectedCategories([]);
              if (showCentresStep) {
                setSelectedCenter('all');
                setActiveView('centres');
              } else {
                setSelectedYears([]);
                setActiveView('yearly');
              }
            } else if (isCentres) {
              setSelectedCenter('all');
              setSelectedDept('all');
              setSelectedYears([]);
              setActiveView('yearly');
            }
          };

          const pieData = activeData.filter((d) => (d.entries || 0) > 0);
          const isHorizontalBar = chartType === 'horizontal';

          const viewTabs = isDeptRole
            ? [
                { id: 'categories', label: 'Categories', icon: IconFolder },
                { id: 'monthly', label: 'Monthly Trend', icon: IconCalendarStats },
                { id: 'yearly', label: 'Year-Wise', icon: IconCalendar },
              ]
            : [
                { id: 'categories', label: 'Categories', icon: IconFolder },
                ...(showCentresStep ? [{ id: 'centres', label: 'Centres', icon: IconBuilding }] : []),
                { id: 'departments', label: 'Departments', icon: IconBuilding },
                { id: 'monthly', label: 'Monthly Trend', icon: IconCalendarStats },
                { id: 'yearly', label: 'Year-Wise', icon: IconCalendar },
              ];

          const crumbs = [];
          crumbs.push({
            label: 'All Years',
            active: isYearly,
            onClick: () => {
              setSelectedYears([]);
              setSelectedMonths([]);
              if (!isDeptRole) setSelectedDept('all');
              if (isEditor) setSelectedCenter('all');
              setSelectedCategories([]);
              setActiveView('yearly');
            },
          });
          if (selectedYears.length > 0) {
            crumbs.push({
              label: selectedYears.join(', '),
              active: isDeptRole ? isMonthly : (showCentresStep ? isCentres : isDepartments),
              onClick: () => {
                setSelectedMonths([]);
                setSelectedCategories([]);
                if (isDeptRole) setActiveView('monthly');
                else if (showCentresStep) { setSelectedCenter('all'); setSelectedDept('all'); setActiveView('centres'); }
                else { setSelectedDept('all'); setActiveView('departments'); }
              },
            });
          }
          if (showCentresStep && selectedCenter !== 'all') {
            crumbs.push({
              label: selectedCenter,
              active: isDepartments,
              onClick: () => {
                setSelectedDept('all');
                setSelectedMonths([]);
                setSelectedCategories([]);
                setActiveView('departments');
              },
            });
          }
          if (!isDeptRole && selectedDept !== 'all') {
            crumbs.push({
              label: selectedDept,
              active: isMonthly,
              onClick: () => {
                setSelectedMonths([]);
                setSelectedCategories([]);
                setActiveView('monthly');
              },
            });
          }
          if (selectedMonths.length > 0) {
            crumbs.push({
              label: selectedMonths.map((m) => MONTH_SHORT[Number(m) - 1]).join(', '),
              active: isCategories,
              onClick: () => {
                setSelectedCategories([]);
                setActiveView('categories');
              },
            });
          }

          const chartTypeOptions = [
            { id: 'bar', label: 'Bar', icon: IconChartBar },
            { id: 'horizontal', label: 'Horizontal', icon: IconAlignBoxLeftMiddle },
            { id: 'line', label: 'Line', icon: IconChartLine },
            { id: 'area', label: 'Area', icon: IconChartArea },
            { id: 'pie', label: 'Pie', icon: IconChartPie },
            { id: 'donut', label: 'Donut', icon: IconChartDonut },
          ];

          const maxCharsPerLine = activeData.length <= 4 ? 26 : activeData.length <= 6 ? 19 : activeData.length <= 9 ? 14 : 11;
          const renderWrappedCategoryTick = ({ x, y, payload }) => {
            const lines = wrapLabelLines(payload?.value, maxCharsPerLine, 3);
            const matched = activeData.find((d) => d.label === payload?.value);
            return (
              <g
                transform={`translate(${x},${y + 10})`}
                style={{ cursor: 'pointer' }}
                onClick={() => matched && handleItemClick(matched)}
              >
                <text x={0} y={0} textAnchor="middle" fill={textPrimary} fontSize={11.5} fontWeight={500}>
                  {lines.map((line, i) => (
                    <tspan key={i} x={0} dy={i === 0 ? '0.4em' : '1.3em'}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          };

          return (
            <div className="analytics-card">
              {/* Role-Ordered Underline Tabs */}
              <div className="analytics-view-tabs" role="tablist" aria-label="Analytics chart view">
                {viewTabs.map((tab) => {
                  const TabIcon = tab.icon;
                  const isActive = activeView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`analytics-view-tab${isActive ? ' active' : ''}`}
                      onClick={() => setActiveView(tab.id)}
                    >
                      <TabIcon size={16} stroke={1.9} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="analytics-card-body">
                {!isYearly && crumbs.length > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '0.78rem' }}>
                    {crumbs.map((c, idx) => (
                      <React.Fragment key={`${c.label}-${idx}`}>
                        {idx > 0 && <IconChevronRight size={13} style={{ color: textMuted, flexShrink: 0 }} />}
                        <button
                          type="button"
                          onClick={c.onClick}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: '2px 4px',
                            borderRadius: '5px',
                            fontWeight: c.active ? 700 : 600,
                            color: c.active ? textPrimary : '#2563eb',
                            cursor: c.active ? 'default' : 'pointer',
                          }}
                        >
                          {c.label}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    {!isYearly && (
                      <button
                        type="button"
                        onClick={handleBack}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: `1px solid ${cardBorder}`,
                          backgroundColor: surfaceBg,
                          color: textPrimary,
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <IconArrowLeft size={14} />
                        <span>Back</span>
                      </button>
                    )}
                    <div>
                      <h3 className="analytics-card-title" style={{ fontSize: '1.08rem' }}>
                        {activeTitle}
                      </h3>
                      <p className="analytics-card-sub" style={{ fontSize: '0.8rem' }}>
                        {activeSub}
                      </p>
                    </div>
                  </div>

                  <div className="analytics-segmented" role="group" aria-label="Chart type" style={{ flexWrap: 'wrap' }}>
                    {chartTypeOptions.map((opt) => {
                      const OptIcon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`analytics-seg-btn${chartType === opt.id ? ' active' : ''}`}
                          onClick={() => setChartType(opt.id)}
                        >
                          <OptIcon size={14} stroke={1.9} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeData.length === 0 || ((chartType === 'donut' || chartType === 'pie') && pieData.length === 0) ? (
                  <div style={{ height: '490px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: textMuted, fontSize: '0.9rem' }}>
                    <span>No entries found for this filter combination.</span>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleReset}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: `1px solid ${cardBorder}`,
                          backgroundColor: surfaceBg,
                          color: textPrimary,
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <IconRotateClockwise size={14} />
                        <span>Reset Filters</span>
                      </button>
                    )}
                  </div>
                ) : isHorizontalBar ? (
                  <div style={{ width: '100%', height: Math.max(460, Math.min(720, activeData.length * 42)) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeData} layout="vertical" margin={{ top: 8, right: 48, left: 10, bottom: 8 }}>
                        <defs>
                          {CHART_COLORS.map((hex, i) => (
                            <linearGradient key={`hGrad-${i}`} id={`hGrad-${i}`} x1="0" y1="0" x2="1" y2="0">
                              <stop offset="0%" stopColor={hex} stopOpacity={0.78} />
                              <stop offset="100%" stopColor={hex} stopOpacity={1} />
                            </linearGradient>
                          ))}
                        </defs>
                        <CartesianGrid strokeDasharray="4 4" stroke={gridStroke} strokeOpacity={0.65} horizontal={false} />
                        <XAxis type="number" tick={{ fill: textMuted, fontSize: 12, fontWeight: 500 }} allowDecimals={false} axisLine={false} tickLine={false} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={isCategories ? 268 : (isDepartments || isCentres) ? 148 : 74}
                          tick={{ fill: textPrimary, fontSize: 12, fontWeight: 600 }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => (isCategories ? fmtShortCat(v, 36) : v)}
                        />
                        <Tooltip content={<CustomTooltip />} cursor={subtleCursor} />
                        <Bar
                          dataKey="entries"
                          radius={[0, 8, 8, 0]}
                          barSize={isYearly ? 38 : 24}
                          background={{ fill: barTrackFill, radius: 8 }}
                          cursor="pointer"
                          onClick={(d) => handleItemClick(d)}
                        >
                          <LabelList dataKey="entries" position="right" offset={8} fill={textPrimary} fontSize={12} fontWeight={700} formatter={(v) => (v > 0 ? v : '')} />
                          {activeData.map((d, idx) => (
                            <Cell key={d.label} fill={`url(#hGrad-${idx % CHART_COLORS.length})`} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: '490px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      {chartType === 'line' ? (
                        <LineChart data={activeData} margin={{ top: 26, right: 28, left: -8, bottom: isCategories ? 24 : 12 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                          <XAxis
                            dataKey="label"
                            interval={0}
                            height={isCategories ? 62 : 30}
                            tick={isCategories ? renderWrappedCategoryTick : { fill: textPrimary, fontSize: 12, fontWeight: 500 }}
                            axisLine={{ stroke: cardBorder }}
                            tickLine={false}
                          />
                          <YAxis tick={{ fill: textMuted, fontSize: 12 }} allowDecimals={false} axisLine={false} tickLine={false} />
                          <Tooltip content={<CustomTooltip />} />
                          <Line
                            type="monotone"
                            dataKey="entries"
                            stroke="#2563eb"
                            strokeWidth={3}
                            dot={(props) => {
                              const { cx, cy, index } = props;
                              if (cx == null || cy == null) return null;
                              return (
                                <circle
                                  key={`dot-${index}`}
                                  cx={cx}
                                  cy={cy}
                                  r={6}
                                  fill={CHART_COLORS[index % CHART_COLORS.length]}
                                  stroke="#ffffff"
                                  strokeWidth={2}
                                  style={{ cursor: 'pointer' }}
                                />
                              );
                            }}
                            activeDot={{ r: 8, cursor: 'pointer', onClick: (_, p) => handleItemClick(p?.payload) }}
                          >
                            <LabelList dataKey="entries" position="top" offset={12} fill={textPrimary} fontSize={12} fontWeight={600} formatter={(v) => (v > 0 ? v : '')} />
                          </Line>
                        </LineChart>
                      ) : chartType === 'area' ? (
                        <AreaChart data={activeData} margin={{ top: 26, right: 28, left: -8, bottom: isCategories ? 24 : 12 }}>
                          <defs>
                            <linearGradient id="tealBlueArea" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#0d9488" stopOpacity={0.34} />
                              <stop offset="95%" stopColor="#2563eb" stopOpacity={0.04} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                          <XAxis
                            dataKey="label"
                            interval={0}
                            height={isCategories ? 62 : 30}
                            tick={isCategories ? renderWrappedCategoryTick : { fill: textPrimary, fontSize: 12, fontWeight: 500 }}
                            axisLine={{ stroke: cardBorder }}
                            tickLine={false}
                          />
                          <YAxis tick={{ fill: textMuted, fontSize: 12 }} allowDecimals={false} axisLine={false} tickLine={false} />
                          <Tooltip content={<CustomTooltip />} />
                          <Area
                            type="monotone"
                            dataKey="entries"
                            stroke="#0d9488"
                            strokeWidth={2.75}
                            fill="url(#tealBlueArea)"
                            dot={{ r: 5, fill: '#0d9488', stroke: '#ffffff', strokeWidth: 2, cursor: 'pointer' }}
                            activeDot={{ r: 8, cursor: 'pointer', onClick: (_, p) => handleItemClick(p?.payload) }}
                          >
                            <LabelList dataKey="entries" position="top" offset={10} fill={textPrimary} fontSize={12} fontWeight={600} formatter={(v) => (v > 0 ? v : '')} />
                          </Area>
                        </AreaChart>
                      ) : chartType === 'pie' ? (
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="entries"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            outerRadius={166}
                            paddingAngle={1.5}
                            stroke={isDarkMode ? '#111827' : '#ffffff'}
                            strokeWidth={2}
                            label={({ label, value }) => `${isCategories ? fmtShortCat(label, 24) : label} (${value})`}
                            cursor="pointer"
                            onClick={(d) => handleItemClick(d)}
                          >
                            {pieData.map((entry, idx) => (
                              <Cell key={entry.label} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip content={<CustomTooltip />} />
                        </PieChart>
                      ) : chartType === 'donut' ? (
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="entries"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            innerRadius={98}
                            outerRadius={166}
                            paddingAngle={2.5}
                            stroke={isDarkMode ? '#111827' : '#ffffff'}
                            strokeWidth={2}
                            label={({ label, value }) => `${isCategories ? fmtShortCat(label, 24) : label} (${value})`}
                            cursor="pointer"
                            onClick={(d) => handleItemClick(d)}
                          >
                            {pieData.map((entry, idx) => (
                              <Cell key={entry.label} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" fill={textPrimary} style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                            {activeTotal}
                          </text>
                          <text x="50%" y="55%" textAnchor="middle" dominantBaseline="middle" fill={textMuted} style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                            Total Entries
                          </text>
                          <Tooltip content={<CustomTooltip />} />
                        </PieChart>
                      ) : (
                        <BarChart data={activeData} margin={{ top: 28, right: 20, left: -8, bottom: isCategories ? 24 : 12 }}>
                          <defs>
                            {CHART_COLORS.map((hex, i) => (
                              <linearGradient key={`vGrad-${i}`} id={`vGrad-${i}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={hex} stopOpacity={1} />
                                <stop offset="100%" stopColor={hex} stopOpacity={0.74} />
                              </linearGradient>
                            ))}
                          </defs>
                          <CartesianGrid strokeDasharray="4 4" stroke={gridStroke} strokeOpacity={0.65} vertical={false} />
                          <XAxis
                            dataKey="label"
                            interval={0}
                            height={isCategories ? 62 : 30}
                            tick={isCategories ? renderWrappedCategoryTick : { fill: textPrimary, fontSize: 12, fontWeight: 600 }}
                            axisLine={{ stroke: cardBorder }}
                            tickLine={false}
                          />
                          <YAxis tick={{ fill: textMuted, fontSize: 12, fontWeight: 500 }} allowDecimals={false} axisLine={false} tickLine={false} />
                          <Tooltip content={<CustomTooltip />} cursor={subtleCursor} />
                          <Bar
                            dataKey="entries"
                            radius={[8, 8, 0, 0]}
                            maxBarSize={isYearly ? 76 : 48}
                            background={{ fill: barTrackFill, radius: 8 }}
                            cursor="pointer"
                            onClick={(d) => handleItemClick(d)}
                          >
                            <LabelList dataKey="entries" position="top" offset={8} fill={textPrimary} fontSize={12} fontWeight={700} formatter={(v) => (v > 0 ? v : '')} />
                            {activeData.map((d, idx) => (
                              <Cell key={d.label} fill={`url(#vGrad-${idx % CHART_COLORS.length})`} />
                            ))}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          );
        })()
      )}
    </div>
  );
};

export default Analytics;
