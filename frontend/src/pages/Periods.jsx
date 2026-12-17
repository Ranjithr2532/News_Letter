import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { baseURL } from '../api/api';
import { useUser } from '../context/UserContext';
import { useTheme } from '../context/ThemeContext';
import DeadlineModal from '../components/DeadlineModal';
import {
  IconChevronRight,
  IconDownload,
  IconEye,
  IconUser,
  IconPhoto,
  IconCalendarEvent,
  IconCalendar,
  IconCheck,
  IconCircleCheck,
  IconLock,
  IconLockOpen,
  IconX,
  IconFilter,
  IconRotateClockwise,
  IconFileText,
  IconClock,
  IconLoader2,
  IconUsersGroup,
  IconBuilding,
  IconShield,
  IconFolder,
  IconArrowLeft,
  IconHome,
  IconUpload,
  IconTrash,
  IconFile,
  IconAlertCircle,
  IconExternalLink,
  IconSearch,
  IconChevronDown,
} from '@tabler/icons-react';

const getMonthBlockClass = (monthIndex) => {
  if (monthIndex < 4) return 'month-block-1'; // Jan - Apr: Vibrant Royal Blue
  if (monthIndex < 8) return 'month-block-2'; // May - Aug: Vibrant Deep Indigo
  return 'month-block-3'; // Sep - Dec: Fresh Teal & Emerald
};

export const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const MONTH_NAMES_ABBREV = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const Periods = () => {
  const { user } = useUser();
  const { isDarkMode } = useTheme();
  const navigate = useNavigate();

  const currentRole = (user?.activeRole || user?.role || '').toLowerCase().trim();
  const isEditor = currentRole === 'edit' || currentRole === 'editor';
  const isAdmin = currentRole === 'admin';
  const isChUser = currentRole === 'ch';
  const isGhUser = currentRole === 'gh';
  const curYr = new Date().getFullYear();
  const curMonth = new Date().getMonth() + 1;
  const currentYearStr = String(curYr);
  const defaultFromYear = currentYearStr;
  const defaultFromMonth = '1';
  const defaultToYear = currentYearStr;
  const defaultToMonth = '12'; // Default to full 12 months (Jan to Dec)

  const [periods, setPeriods] = useState([]);
  const [availableYears, setAvailableYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  // Published PDF Uploads map (key: `${start_date}_${end_date}`)
  const [publishedUploads, setPublishedUploads] = useState({});

  // 12-Month Publication Calendar Modal (for Editor)
  const [showPublicationCalendarModal, setShowPublicationCalendarModal] = useState(false);
  const [showPublishedNewslettersModal, setShowPublishedNewslettersModal] = useState(false);
  const [publishedMonthFilter, setPublishedMonthFilter] = useState('all');
  const [calendarSelectedYear, setCalendarSelectedYear] = useState(currentYearStr);
  const [selectedCalendarMonthIndex, setSelectedCalendarMonthIndex] = useState(new Date().getMonth());

  // Direct PDF Upload state for 12-Month Publication Calendar
  const [uploadingSlotKey, setUploadingSlotKey] = useState(null);
  const [dragOverSlotKey, setDragOverSlotKey] = useState(null);

  // PDF Delete Confirmation Modal state
  const [deletePdfModal, setDeletePdfModal] = useState({
    isOpen: false,
    uploadId: null,
    title: '',
    isDeleting: false,
  });

  // Admin & CH Role: Centers, Centre Heads, and Group Heads data
  const [allCenters, setAllCenters] = useState([]);
  const [allChs, setAllChs] = useState([]);
  const [allGhs, setAllGhs] = useState([]);
  const [selectedCenter, setSelectedCenter] = useState('all');
  const [centerGroups, setCenterGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState('all');

  const [downloadingCombined, setDownloadingCombined] = useState(false);

  // Finalize popup state (for GH role)
  const [finalizeModalPeriod, setFinalizeModalPeriod] = useState(null);

  // Period Data Preview Modal State (Option A: View data preview from Periods card)
  const [showPeriodPreviewModal, setShowPeriodPreviewModal] = useState(false);
  const [previewPeriodMeta, setPreviewPeriodMeta] = useState(null);
  const [previewEntries, setPreviewEntries] = useState([]);
  const [previewCategories, setPreviewCategories] = useState([]);
  const [previewContributors, setPreviewContributors] = useState([]);
  const [loadingPreviewData, setLoadingPreviewData] = useState(false);
  const [selectedCenterFilter, setSelectedCenterFilter] = useState('all');
  const [selectedContributorId, setSelectedContributorId] = useState('all');
  const [previewPhoto, setPreviewPhoto] = useState(null);
  const [submittingFinalize, setSubmittingFinalize] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [pdfMatches, setPdfMatches] = useState({});
  const [loadingPdfMatches, setLoadingPdfMatches] = useState(false);
  const [activePdfPage, setActivePdfPage] = useState(null);
  const [pdfJumpKey, setPdfJumpKey] = useState(0);
  const [publishedPdfModal, setPublishedPdfModal] = useState(null);

  const jumpToPdfPage = (pageNo) => {
    if (!pageNo) return;
    setActivePdfPage(pageNo);
    setPdfJumpKey((k) => k + 1);
  };

  // Re-open / Unlock popup state (for GH & Admin roles)
  const [reopenModalPeriod, setReopenModalPeriod] = useState(null);
  const [submittingReopen, setSubmittingReopen] = useState(false);

  // Department Selection Modal for View Categories (when multiple departments exist in a half)
  const [deptSelectModal, setDeptSelectModal] = useState(null);

  // Department Selection Modal for Download (when multiple departments exist in a half)
  const [downloadSelectModal, setDownloadSelectModal] = useState(null);

  const [creatingHalfKey, setCreatingHalfKey] = useState(null);

  // Defaults to current year (e.g. '2026') on mount
  const [filterMode, setFilterMode] = useState(currentYearStr);

  // Year & Month Range Filter States (FROM & TO)
  const [selectedFromYear, setSelectedFromYear] = useState(defaultFromYear);
  const [selectedFromMonth, setSelectedFromMonth] = useState(defaultFromMonth);
  const [selectedToYear, setSelectedToYear] = useState(defaultToYear);
  const [selectedToMonth, setSelectedToMonth] = useState(defaultToMonth);

  // Single Popup State for FROM / TO Picker
  const [activePicker, setActivePicker] = useState(null); // null | 'FROM' | 'TO'
  const [pickerStep, setPickerStep] = useState(1); // 1 = Years, 2 = Months
  const [pickerTempYear, setPickerTempYear] = useState(curYr);
  const pickerRef = useRef(null);

  // Close popup on Escape key or clicking outside
  useEffect(() => {
    if (!activePicker) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActivePicker(null);
      }
    };

    const handleMouseDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        const clickedTrigger = e.target.closest('[data-picker-trigger]');
        if (!clickedTrigger) {
          setActivePicker(null);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [activePicker]);

  const handleTogglePicker = (target) => {
    if (activePicker === target) {
      setActivePicker(null);
    } else {
      const curValYear = target === 'FROM' ? parseInt(selectedFromYear, 10) : parseInt(selectedToYear, 10);
      const fromY = parseInt(selectedFromYear, 10) || curYr;
      const initialYear = target === 'TO' ? Math.max(curValYear || curYr, fromY) : (curValYear || curYr);
      setPickerTempYear(initialYear);
      setPickerStep(1); // Clicking a field opens Step 1 - Years
      setActivePicker(target);
    }
  };

  const applyRangeFilter = (fromYearStr, fromMonthStr, toYearStr, toMonthStr) => {
    setSelectedFromYear(fromYearStr);
    setSelectedFromMonth(fromMonthStr);
    setSelectedToYear(toYearStr);
    setSelectedToMonth(toMonthStr);

    const fY = parseInt(fromYearStr, 10);
    const fM = parseInt(fromMonthStr, 10);
    const tY = parseInt(toYearStr, 10);
    const tM = parseInt(toMonthStr, 10);

    const sPad = String(fM).padStart(2, '0');
    const ePad = String(tM).padStart(2, '0');
    const lastDayTo = new Date(tY, tM, 0).getDate();
    const sDate = `${fY}-${sPad}-01`;
    const eDate = `${tY}-${ePad}-${String(lastDayTo).padStart(2, '0')}`;

    const targetCenter = isEditor ? selectedCenter : (isChUser ? user?.center : undefined);
    fetchAvailableCategories(selectedGroup, targetCenter, fromYearStr, toYearStr, (fY === tY && fM === tM) ? String(fM) : '', sDate, eDate);
  };

  const handleSelectFrom = (year, month) => {
    const fY = parseInt(year, 10);
    const fM = parseInt(month, 10);
    let tY = parseInt(selectedToYear, 10);
    let tM = parseInt(selectedToMonth, 10);

    // If user picks a FROM later than TO, set TO to the same month
    if (fY * 12 + fM > tY * 12 + tM) {
      tY = fY;
      tM = fM;
    }

    applyRangeFilter(String(fY), String(fM), String(tY), String(tM));
  };

  const handleSelectTo = (year, month) => {
    let fY = parseInt(selectedFromYear, 10);
    let fM = parseInt(selectedFromMonth, 10);
    const tY = parseInt(year, 10);
    const tM = parseInt(month, 10);

    // If the user picks a TO earlier than FROM, set FROM to the same month automatically
    if (tY * 12 + tM < fY * 12 + fM) {
      fY = tY;
      fM = tM;
    }

    applyRangeFilter(String(fY), String(fM), String(tY), String(tM));
  };

  // Every year from 2023 up to the current year (newest/current year first)
  const selectablePickerYears = useMemo(() => {
    const list = [];
    for (let y = curYr; y >= 2023; y--) {
      list.push(y);
    }
    return list.length > 0 ? list : [curYr];
  }, [curYr]);

  // Selected year for the static 12-month calendar grid
  const [selectedGridYear, setSelectedGridYear] = useState(String(curYr));

  // Backward-compatibility aliases for legacy helpers and child functions
  const selectedFilterYear = selectedGridYear;
  const setSelectedFilterYear = (yr) => {
    const yrStr = String(yr);
    setSelectedGridYear(yrStr);
    setSelectedFromYear(yrStr);
    setSelectedFromMonth('1');
    setSelectedToYear(yrStr);
    setSelectedToMonth('12');
    const targetCenter = isEditor ? selectedCenter : (isChUser ? user?.center : undefined);
    fetchPeriods(yrStr, yrStr, '', selectedGroup, targetCenter, 'year', yrStr, yrStr);
    fetchAvailableCategories(selectedGroup, targetCenter, yrStr, yrStr);
  };
  const selectedFilterMonth = selectedFromMonth === selectedToMonth && selectedFromYear === selectedToYear ? selectedFromMonth : '';
  const setSelectedFilterMonth = (mo) => {
    if (mo) {
      applyRangeFilter(selectedFromYear, String(mo), selectedToYear, String(mo));
    } else {
      applyRangeFilter(selectedFromYear, '1', selectedToYear, '12');
    }
  };

  // Available Categories for Category-Wise Filter & Download
  const [availableCategories, setAvailableCategories] = useState([]);
  const [selectedFilterCategory, setSelectedFilterCategory] = useState('all');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const categoryDropdownRef = useRef(null);
  const categorySearchInputRef = useRef(null);

  const fetchPublishedUploads = async () => {
    try {
      const res = await api.get('/newsletter-upload/');
      const list = res.data || [];
      const map = {};
      list.forEach((item) => {
        if (item.start_date && item.end_date) {
          const key = `${item.start_date}_${item.end_date}`;
          map[key] = item;
        }
      });
      setPublishedUploads(map);
    } catch (err) {
      console.error('Failed to fetch published newsletter uploads:', err);
    }
  };

  useEffect(() => {
    if (categoryDropdownOpen && categorySearchInputRef.current) {
      categorySearchInputRef.current.focus();
    }
  }, [categoryDropdownOpen]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(event.target)) {
        setCategoryDropdownOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setCategoryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const filteredCategories = useMemo(() => {
    const q = categorySearchQuery.trim().toLowerCase();
    if (!q) return availableCategories;
    return availableCategories.filter((c) => (c.name || '').toLowerCase().includes(q));
  }, [availableCategories, categorySearchQuery]);

  useEffect(() => {
    if (!user) {
      navigate('/');
      return;
    }

    const userGroup = user.group || user.group_name || '';

    const initPeriods = async () => {
      // 1. Fetch Centers, Centre Heads, and Group Heads for institutional hierarchy
      try {
        const promises = [api.get('/users/ghs/list')];
        if (isEditor || isChUser) {
          promises.push(api.get('/users/chs/list'));
        }
        if (isEditor) {
          promises.push(api.get('/users/centers/list'));
        }
        const results = await Promise.all(promises);
        setAllGhs(results[0]?.data || []);
        if (isEditor || isChUser) {
          setAllChs(results[1]?.data || []);
        }
        if (isEditor) {
          setAllCenters(results[2]?.data || []);
        }
      } catch (hierarchyErr) {
        console.error('Failed to fetch centers/chs/ghs:', hierarchyErr);
      }

      // 2. Fetch available categories (scoped to department/center, including custom categories)
      try {
        const initialCenter = isEditor ? 'all' : (isChUser ? user?.center : undefined);
        const initialGroup = 'all';
        let catUrl = '/categories/?include_custom=true';
        const catParams = [];
        if (initialCenter && initialCenter !== 'all') {
          catParams.push(`center=${encodeURIComponent(initialCenter)}`);
        }
        if (initialGroup && initialGroup !== 'all') {
          catParams.push(`group_name=${encodeURIComponent(initialGroup)}`);
        } else if (!isEditor && !isChUser) {
          const uGrp = user?.group || user?.group_name || '';
          if (uGrp) catParams.push(`group_name=${encodeURIComponent(uGrp)}`);
        }
        if (catParams.length > 0) catUrl += '&' + catParams.join('&');
        const catRes = await api.get(catUrl);
        const rawCats = catRes.data || [];
        const uniqueCats = [];
        const seenNames = new Set();
        for (const cat of rawCats) {
          const norm = (cat.name || '').trim().toLowerCase();
          if (norm && !seenNames.has(norm)) {
            seenNames.add(norm);
            uniqueCats.push(cat);
          }
        }
        setAvailableCategories(uniqueCats);
      } catch (catErr) {
        console.error('Failed to fetch categories:', catErr);
      }

      // 3. If CH, fetch all active groups under this center
      if (isChUser && user?.center) {
        setSelectedCenter(user.center);
        try {
          const gRes = await api.get(
            `/users/groups/list?center=${encodeURIComponent(user.center)}`
          );
          setCenterGroups(gRes.data || []);
        } catch (gErr) {
          console.error('Failed to fetch center groups:', gErr);
        }
      }

      // 4. Fetch available years, published uploads, and load current year's periods
      const initialCenter = isEditor ? 'all' : (isChUser ? user?.center : undefined);
      const initialGroup = 'all';
      setSelectedGroup('all');
      fetchAvailableYears(initialGroup, initialCenter);
      fetchPublishedUploads();
      fetchPeriods(currentYearStr, currentYearStr, '', initialGroup, initialCenter, 'single');
    };

    initPeriods();
  }, [user, navigate]);

  const chMapByCenter = useMemo(() => {
    const map = {};
    allChs.forEach((ch) => {
      if (ch.center) map[ch.center] = ch;
    });
    return map;
  }, [allChs]);

  const ghMapByGroup = useMemo(() => {
    const map = {};
    allGhs.forEach((gh) => {
      const grp = (gh.group || gh.group_name || '').trim().toUpperCase();
      const ctr = (gh.center || '').trim().toUpperCase();
      if (grp) {
        if (ctr) {
          map[`${ctr}_${grp}`] = gh;
        }
        if (!map[grp]) {
          map[grp] = gh;
        }
      }
    });
    return map;
  }, [allGhs]);

  const fetchAvailableYears = async (
    grp = selectedGroup,
    targetCenter = (isEditor ? selectedCenter : isChUser ? user?.center : undefined)
  ) => {
    try {
      let url = '/periods/years/?';
      const params = [];
      if (targetCenter && targetCenter !== 'all') {
        params.push(`center=${encodeURIComponent(targetCenter)}`);
      }
      if (grp && grp !== 'all') {
        params.push(`group_name=${encodeURIComponent(grp)}`);
      } else if (!isEditor && !isChUser) {
        const userGroup = user?.group || user?.group_name || '';
        if (userGroup) params.push(`group_name=${encodeURIComponent(userGroup)}`);
      }
      url += params.join('&');
      const res = await api.get(url);
      const fetchedYears = res?.data || [];
      const defaultYears = [curYr, curYr - 1, curYr - 2, curYr - 3];
      const combined = Array.from(new Set([...fetchedYears, ...defaultYears])).sort((a, b) => b - a);
      setAvailableYears(combined);
    } catch (err) {
      console.error('Failed to fetch period years:', err);
      setAvailableYears([curYr, curYr - 1, curYr - 2, curYr - 3]);
    }
  };

  const fetchAvailableCategories = async (
    grp = selectedGroup,
    targetCenter = (isEditor ? selectedCenter : isChUser ? user?.center : undefined),
    fromYr = selectedFromYear,
    toYr = selectedToYear,
    mo = selectedFilterMonth
  ) => {
    try {
      let url = '/categories/?include_custom=true';
      const params = [];
      if (targetCenter && targetCenter !== 'all') {
        params.push(`center=${encodeURIComponent(targetCenter)}`);
      }
      if (grp && grp !== 'all') {
        params.push(`group_name=${encodeURIComponent(grp)}`);
      } else if (!isEditor && !isChUser) {
        const userGroup = user?.group || user?.group_name || '';
        if (userGroup) params.push(`group_name=${encodeURIComponent(userGroup)}`);
      }
      if (fromYr && toYr) {
        params.push(`from_year=${Math.min(parseInt(fromYr, 10), parseInt(toYr, 10))}`);
        params.push(`to_year=${Math.max(parseInt(fromYr, 10), parseInt(toYr, 10))}`);
      }
      if (mo) {
        params.push(`month=${mo}`);
      }
      if (params.length > 0) {
        url += '&' + params.join('&');
      }
      const res = await api.get(url);
      const fetchedCats = res.data || [];
      const uniqueCats = [];
      const seenNames = new Set();
      for (const cat of fetchedCats) {
        const norm = (cat.name || '').trim().toLowerCase();
        if (norm && !seenNames.has(norm)) {
          seenNames.add(norm);
          uniqueCats.push(cat);
        }
      }
      setAvailableCategories(uniqueCats);
      setSelectedFilterCategory((prev) => {
        if (prev === 'all') return 'all';
        const exists = uniqueCats.some((c) => c.name.toLowerCase() === prev.toLowerCase());
        return exists ? prev : 'all';
      });
    } catch (catErr) {
      console.error('Failed to fetch available categories:', catErr);
    }
  };


  // 1. Top 3 quick buttons: Current Year + 2 previous years (Total 3 years: e.g. 2026, 2025, 2024)
  const topThreeYears = useMemo(() => [curYr, curYr - 1, curYr - 2], [curYr]);

  // 2. More Years List (from curYr - 3 down to 2023)
  const moreYearsList = useMemo(() => {
    const list = [];
    for (let y = curYr - 3; y >= 2023; y--) {
      list.push(y);
    }
    availableYears.forEach((y) => {
      if (!topThreeYears.includes(y) && !list.includes(y)) {
        list.push(y);
      }
    });
    list.sort((a, b) => b - a);
    return list;
  }, [curYr, topThreeYears, availableYears]);

  // 12-Month Calendar Grid Data for the Editor Publication Timetable
  const calendarMonthsData = useMemo(() => {
    const yr = parseInt(calendarSelectedYear || currentYearStr, 10);
    const monthDefs = [
      { fullName: 'January', name: 'Jan', index: 0 },
      { fullName: 'February', name: 'Feb', index: 1 },
      { fullName: 'March', name: 'Mar', index: 2 },
      { fullName: 'April', name: 'April', index: 3 },
      { fullName: 'May', name: 'May', index: 4 },
      { fullName: 'June', name: 'June', index: 5 },
      { fullName: 'July', name: 'July', index: 6 },
      { fullName: 'August', name: 'Aug', index: 7 },
      { fullName: 'September', name: 'Sept', index: 8 },
      { fullName: 'October', name: 'Oct', index: 9 },
      { fullName: 'November', name: 'Nov', index: 10 },
      { fullName: 'December', name: 'Dec', index: 11 },
    ];

    return monthDefs.map((m) => {
      const padMo = String(m.index + 1).padStart(2, '0');
      const lastDay = new Date(yr, m.index + 1, 0).getDate();

      const h1Start = `${yr}-${padMo}-01`;
      const h1End = `${yr}-${padMo}-15`;
      const h1Key = `${h1Start}_${h1End}`;
      const h1Upload = publishedUploads[h1Key] || null;

      const h2Start = `${yr}-${padMo}-16`;
      const h2End = `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;
      const h2Key = `${h2Start}_${h2End}`;
      const h2Upload = publishedUploads[h2Key] || null;

      const publishedCount = (h1Upload ? 1 : 0) + (h2Upload ? 1 : 0);

      return {
        ...m,
        year: yr,
        lastDay,
        publishedCount,
        isPublished: publishedCount > 0,
        h1: {
          startDate: h1Start,
          endDate: h1End,
          label: `${m.name} 01 – 15`,
          upload: h1Upload,
        },
        h2: {
          startDate: h2Start,
          endDate: h2End,
          label: `${m.name} 16 – End`,
          upload: h2Upload,
        },
      };
    });
  }, [calendarSelectedYear, publishedUploads, currentYearStr]);

  const yearUploadsList = useMemo(() => {
    const yr = String(calendarSelectedYear || selectedFilterYear || currentYearStr);
    const items = Object.values(publishedUploads).filter((item) => {
      if (!item || !item.start_date) return false;
      return item.start_date.startsWith(yr);
    });
    items.sort((a, b) => (a.start_date > b.start_date ? 1 : -1));
    return items;
  }, [publishedUploads, calendarSelectedYear, selectedFilterYear, currentYearStr]);

  const filteredYearUploadsList = useMemo(() => {
    if (publishedMonthFilter === 'all') return yearUploadsList;
    const padMo = String(publishedMonthFilter).padStart(2, '0');
    return yearUploadsList.filter((item) => {
      const parts = (item.start_date || '').split('-');
      return parts[1] === padMo;
    });
  }, [yearUploadsList, publishedMonthFilter]);

  const formatPublishedDate = (sDate, eDate) => {
    if (!sDate) return '';
    try {
      const parts = sDate.split('-');
      const mIdx = parseInt(parts[1], 10) - 1;
      const mName = MONTH_NAMES_FULL[mIdx] || parts[1];
      const sDay = parts[2];
      const eDay = eDate ? eDate.split('-')[2] : '';
      return `${mName} ${sDay}${eDay ? ` – ${eDay}` : ''}, ${parts[0]}`;
    } catch {
      return `${sDate} to ${eDate}`;
    }
  };

  const fetchPeriods = async (
    mode = currentYearStr,
    filterYear = selectedFilterYear,
    filterMonth = selectedFilterMonth,
    grp = selectedGroup,
    targetCenter = (isEditor ? selectedCenter : isChUser ? user?.center : undefined),
    rangeType = 'range',
    fromYr = selectedFromYear,
    toYr = selectedToYear,
    sDateOverride = null,
    eDateOverride = null
  ) => {
    setLoading(true);
    setError('');
    setFilterMode(mode);
    try {
      let url = '/periods/?';
      const params = [];
      if (targetCenter && targetCenter !== 'all') {
        params.push(`center=${encodeURIComponent(targetCenter)}`);
      }
      if (grp && grp !== 'all') {
        params.push(`group_name=${encodeURIComponent(grp)}`);
      } else if (!isEditor && !isChUser) {
        const userGroup = user?.group || user?.group_name || '';
        if (userGroup) params.push(`group_name=${encodeURIComponent(userGroup)}`);
      }

      if (sDateOverride && eDateOverride) {
        params.push(`start_date=${sDateOverride}`);
        params.push(`end_date=${eDateOverride}`);
      } else if (mode === 'all' || filterYear === 'all' || rangeType === 'all') {
        params.push('all_years=true');
        if (filterMonth) {
          params.push(`month=${filterMonth}`);
        }
      } else if (rangeType === 'past2' || mode === 'past2') {
        params.push(`from_year=${curYr - 1}`);
        params.push(`to_year=${curYr}`);
        if (filterMonth) {
          params.push(`month=${filterMonth}`);
        }
      } else if (rangeType === 'past3' || mode === 'past3') {
        params.push(`from_year=${curYr - 2}`);
        params.push(`to_year=${curYr}`);
        if (filterMonth) {
          params.push(`month=${filterMonth}`);
        }
      } else if (rangeType === 'range' || mode === 'range') {
        const minY = Math.min(parseInt(fromYr || curYr - 2, 10), parseInt(toYr || curYr, 10));
        const maxY = Math.max(parseInt(fromYr || curYr - 2, 10), parseInt(toYr || curYr, 10));
        params.push(`from_year=${minY}`);
        params.push(`to_year=${maxY}`);
        if (filterMonth) {
          params.push(`month=${filterMonth}`);
        }
      } else {
        const yrToSend = filterYear || (mode && !isNaN(parseInt(mode, 10)) ? mode : currentYearStr);
        params.push(`year=${yrToSend}`);
        if (filterMonth) {
          params.push(`month=${filterMonth}`);
        }
      }
      url += params.join('&');
      const res = await api.get(url);
      setPeriods(res.data || []);
    } catch (err) {
      console.error('Failed to fetch periods:', err);
      setError('Failed to load newsletter periods.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectCenter = async (centerName) => {
    setSelectedCenter(centerName);
    setSelectedGroup('all');
    if (centerName === 'all') {
      setCenterGroups([]);
      fetchPeriods(filterMode, selectedFilterYear, selectedFilterMonth, 'all', 'all');
      fetchAvailableYears('all', 'all');
      fetchAvailableCategories('all', 'all');
    } else {
      try {
        const gRes = await api.get(`/users/groups/list?center=${encodeURIComponent(centerName)}`);
        setCenterGroups(gRes.data || []);
      } catch (e) {
        console.error('Failed to fetch center groups:', e);
      }
      fetchPeriods(filterMode, selectedFilterYear, selectedFilterMonth, 'all', centerName);
      fetchAvailableYears('all', centerName);
      fetchAvailableCategories('all', centerName);
    }
  };

  const handleResetAllFilters = () => {
    const defaultCenter = isEditor ? 'all' : (user?.center || 'all');
    setSelectedCenter(defaultCenter);
    setSelectedGroup('all');
    if (isEditor) {
      setCenterGroups([]);
    }
    setSelectedGridYear(String(curYr));
    setSelectedFromYear(defaultFromYear);
    setSelectedFromMonth(defaultFromMonth);
    setSelectedToYear(defaultToYear);
    setSelectedToMonth(defaultToMonth);
    setSelectedFilterCategory('all');
    setActivePicker(null);

    fetchPeriods(String(curYr), String(curYr), '', 'all', defaultCenter, 'year', String(curYr), String(curYr));
    fetchAvailableYears('all', defaultCenter);
    fetchAvailableCategories('all', defaultCenter);
  };

  const handleOpenDownloadModal = async (e, period) => {
    if (e) e.stopPropagation();
    if (!period) return;

    setDownloadingId(period.id);
    try {
      let url = `/periods/${period.id}/generate-docx`;
      // For regular members (Scientist/Engineer) when period is not finalized:
      // download ONLY their own entries
      if (!isEditor && !isChUser && !isGhUser && period.edit !== false) {
        url += `?created_by=${user.id}`;
      }
      const response = await api.get(url, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      const userSuffix = (!isEditor && !isChUser && !isGhUser && period.edit !== false && user?.name)
        ? `_${user.name.replace(/\s+/g, '_')}`
        : '';
      const filename = `${period.title.replace(/\s+/g, '_')}${userSuffix}.docx`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('Failed to download period docx:', err);
      let errorMsg = 'Failed to download period document.';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          if (json.detail) errorMsg = json.detail;
        } catch (_) { }
      } else if (err.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      }
      alert(errorMsg);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmFinalize = async () => {
    if (!finalizeModalPeriod) return;
    setSubmittingFinalize(true);
    try {
      await api.post(`/periods/${finalizeModalPeriod.id}/finalize`);
      setPeriods((prev) =>
        prev.map((p) =>
          p.id === finalizeModalPeriod.id ? { ...p, edit: false } : p
        )
      );
      setPreviewPeriodMeta((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          periodsInHalf: (prev.periodsInHalf || []).map((p) =>
            p.id === finalizeModalPeriod.id ? { ...p, edit: false } : p
          ),
        };
      });
      setFinalizeModalPeriod(null);
    } catch (err) {
      console.error('Failed to finalize period:', err);
      alert(err.response?.data?.detail || 'Failed to finalize newsletter.');
    } finally {
      setSubmittingFinalize(false);
    }
  };

  const handleConfirmReopen = async () => {
    if (!reopenModalPeriod) return;
    setSubmittingReopen(true);
    try {
      await api.post(`/periods/${reopenModalPeriod.id}/reopen`);
      setPeriods((prev) =>
        prev.map((p) =>
          p.id === reopenModalPeriod.id ? { ...p, edit: true } : p
        )
      );
      setReopenModalPeriod(null);
    } catch (err) {
      console.error('Failed to reopen period:', err);
      alert(err.response?.data?.detail || 'Failed to re-open newsletter.');
    } finally {
      setSubmittingReopen(false);
    }
  };

  const handleDirectPdfUpload = async (file, startDate, endDate, rangeLabel, existingUpload = null) => {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      alert('Please select a valid PDF file (.pdf).');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      alert('File size exceeds 50MB limit.');
      return;
    }

    const slotKey = `${startDate}_${endDate}`;
    setUploadingSlotKey(slotKey);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('start_date', startDate);
      formData.append('end_date', endDate);
      formData.append('uploaded_by', user.id);

      const defaultTitle =
        existingUpload?.title ||
        file.name.replace(/\.pdf$/i, '').trim() ||
        `The Science of Making — ${rangeLabel}`;
      formData.append('title', defaultTitle);

      await api.post('/newsletter-upload/', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      await fetchPublishedUploads();
      await fetchPeriods(
        filterMode,
        selectedFilterYear,
        selectedFilterMonth,
        selectedGroup,
        isEditor ? selectedCenter : user?.center
      );
    } catch (err) {
      console.error('Failed to upload published newsletter PDF:', err);
      alert(err.response?.data?.detail || 'Failed to upload PDF. Please check server connection.');
    } finally {
      setUploadingSlotKey(null);
      setDragOverSlotKey(null);
    }
  };

  const handleConfirmDeletePdf = async () => {
    if (!deletePdfModal.uploadId) return;
    setDeletePdfModal((prev) => ({ ...prev, isDeleting: true }));
    try {
      await api.delete(`/newsletter-upload/${deletePdfModal.uploadId}?user_id=${user.id}`);
      setDeletePdfModal({ isOpen: false, uploadId: null, title: '', isDeleting: false });
      await fetchPublishedUploads();
      await fetchPeriods(
        filterMode,
        selectedFilterYear,
        selectedFilterMonth,
        selectedGroup,
        isEditor ? selectedCenter : user?.center
      );
    } catch (err) {
      console.error('Failed to delete published PDF:', err);
      alert(err.response?.data?.detail || 'Failed to delete published newsletter PDF.');
      setDeletePdfModal((prev) => ({ ...prev, isDeleting: false }));
    }
  };

  const executeDownloadCombinedDocx = async (overrideParams = null) => {
    const userDept = user?.group || user?.group_name || '';
    const targetCenter =
      overrideParams?.center !== undefined
        ? overrideParams.center
        : (isEditor ? (selectedCenter || 'all') : (user?.center || 'all'));
    const targetGroup =
      overrideParams?.group_name !== undefined
        ? overrideParams.group_name
        : (!isEditor && !isChUser && userDept ? userDept : (selectedGroup || 'all'));
    const targetCategory =
      overrideParams?.category !== undefined
        ? overrideParams.category
        : (selectedFilterCategory && selectedFilterCategory !== 'all' ? selectedFilterCategory : null);

    setDownloadingCombined(true);
    try {
      let url = '/periods/center/generate-combined-docx?';
      if (targetCenter && targetCenter !== 'all') {
        url += `center=${encodeURIComponent(targetCenter)}`;
      } else {
        url += 'center=all';
      }
      if (targetGroup && targetGroup !== 'all') {
        url += `&group_name=${encodeURIComponent(targetGroup)}`;
      }
      if (targetCategory && targetCategory !== 'all') {
        url += `&category=${encodeURIComponent(targetCategory)}`;
      }

      let filenameLabel = '';
      if (targetCategory && targetCategory !== 'all') {
        filenameLabel += `_${targetCategory.replace(/\s+/g, '_')}`;
      }

      if (overrideParams?.start_date && overrideParams?.end_date) {
        url += `&start_date=${overrideParams.start_date}&end_date=${overrideParams.end_date}`;
        filenameLabel += `_${overrideParams.start_date}_to_${overrideParams.end_date}`;
      } else if (overrideParams?.from_year && overrideParams?.to_year) {
        const minY = Math.min(overrideParams.from_year, overrideParams.to_year);
        const maxY = Math.max(overrideParams.from_year, overrideParams.to_year);
        url += `&from_year=${minY}&to_year=${maxY}`;
        if (minY === maxY && overrideParams.month) {
          const padMo = String(overrideParams.month).padStart(2, '0');
          url += `&month=${overrideParams.month}`;
          filenameLabel += `_${minY}_Month_${padMo}`;
        } else {
          filenameLabel += `_${minY}_to_${maxY}`;
        }
      } else if (overrideParams?.all_years) {
        url += '&all_years=true';
        filenameLabel += '_All_Years';
        if (overrideParams.month) {
          const padMo = String(overrideParams.month).padStart(2, '0');
          url += `&month=${overrideParams.month}`;
          filenameLabel += `_Month_${padMo}`;
        }
      } else if (overrideParams?.year) {
        url += `&year=${overrideParams.year}`;
        filenameLabel += `_Year_${overrideParams.year}`;
        if (overrideParams.month) {
          const padMo = String(overrideParams.month).padStart(2, '0');
          url += `&month=${overrideParams.month}`;
          filenameLabel += `_Month_${padMo}`;
        }
      } else {
        // Fall back to active filter range
        const sPad = String(selectedFromMonth).padStart(2, '0');
        const ePad = String(selectedToMonth).padStart(2, '0');
        const lastDay = new Date(parseInt(selectedToYear, 10), parseInt(selectedToMonth, 10), 0).getDate();
        const sDate = `${selectedFromYear}-${sPad}-01`;
        const eDate = `${selectedToYear}-${ePad}-${String(lastDay).padStart(2, '0')}`;
        url += `&start_date=${sDate}&end_date=${eDate}`;
        filenameLabel += `_${sDate}_to_${eDate}`;
      }

      const response = await api.get(url, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;

      const centerClean = (targetCenter && targetCenter !== 'all') ? targetCenter.replace(/\s+/g, '_') : 'CMTI_All_Centers';
      const groupClean = (targetGroup && targetGroup !== 'all') ? `_${targetGroup.replace(/\s+/g, '_')}` : '';
      const filename = `${centerClean}${groupClean}_Newsletter${filenameLabel}.docx`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('Failed to download combined docx:', err);
      let errorMsg = 'No entries found for this selection in the specified period.';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          if (json.detail) errorMsg = json.detail;
        } catch (_) { }
      } else if (err.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      }
      alert(errorMsg);
    } finally {
      setDownloadingCombined(false);
    }
  };

  // Helper: Group periods array into Month Cards based on date range
  const groupPeriodsIntoMonthCards = (
    periodsList,
    sDateStr = `${curYr}-01-01`,
    eDateStr = `${curYr}-12-31`
  ) => {
    const monthMap = {};

    const [sY, sM] = (sDateStr || `${curYr}-01-01`).split('-').map(Number);
    const [eY, eM] = (eDateStr || `${curYr}-12-31`).split('-').map(Number);

    const minTotal = sY * 12 + (sM - 1);
    const maxTotal = eY * 12 + (eM - 1);

    // Pre-populate all months in the selected range
    for (let total = minTotal; total <= maxTotal; total++) {
      const y = Math.floor(total / 12);
      const mIdx = total % 12;
      const padMo = String(mIdx + 1).padStart(2, '0');
      const monthKey = `${y}-${padMo}`;
      const lastDay = new Date(y, mIdx + 1, 0).getDate();

      const h1Start = `${y}-${padMo}-01`;
      const h1End = `${y}-${padMo}-15`;
      const h2Start = `${y}-${padMo}-16`;
      const h2End = `${y}-${padMo}-${String(lastDay).padStart(2, '0')}`;

      const h1Overlaps = h1Start <= eDateStr && h1End >= sDateStr;
      const h2Overlaps = h2Start <= eDateStr && h2End >= sDateStr;

      if (!h1Overlaps && !h2Overlaps) {
        continue;
      }

      monthMap[monthKey] = {
        yearMonthStr: monthKey,
        year: y,
        monthIndex: mIdx,
        monthName: `${MONTH_NAMES_FULL[mIdx]} ${y}`,
        monthAbbrev: MONTH_NAMES_ABBREV[mIdx],
        lastDayOfMonth: lastDay,
        h1Overlaps,
        h2Overlaps,
        half1: [],
        half2: [],
      };
    }

    // Merge DB periods into their respective month cards
    periodsList.forEach((period) => {
      if (!period.start_date) return;
      const [yStr, mStr, dStr] = period.start_date.split('-');
      const pYear = parseInt(yStr, 10);
      const pMonthIndex = parseInt(mStr, 10) - 1;
      const day = parseInt(dStr, 10);
      const pTotal = pYear * 12 + pMonthIndex;

      if (pTotal < minTotal || pTotal > maxTotal) return;

      const padMonth = String(pMonthIndex + 1).padStart(2, '0');
      const monthKey = `${pYear}-${padMonth}`;
      if (monthMap[monthKey]) {
        if (day <= 15) {
          monthMap[monthKey].half1.push(period);
        } else {
          monthMap[monthKey].half2.push(period);
        }
      }
    });

    Object.values(monthMap).forEach((m) => {
      m.half1.sort((a, b) => (a.group_name || '').localeCompare(b.group_name || ''));
      m.half2.sort((a, b) => (a.group_name || '').localeCompare(b.group_name || ''));
    });

    const sortedKeys = Object.keys(monthMap).sort((a, b) => {
      const [yA, mA] = a.split('-').map(Number);
      const [yB, mB] = b.split('-').map(Number);
      if (yA !== yB) return yA - yB;
      return mA - mB;
    });

    return sortedKeys.map((key) => monthMap[key]);
  };

  // Compute live statistics
  const stats = useMemo(() => {
    const total = periods.length;
    const finalized = periods.filter((p) => p.edit === false).length;
    const open = total - finalized;
    return { total, finalized, open };
  }, [periods]);

  // Open Department Selection Modal or navigate directly to specific period
  const handleHalfRowClick = (periodsInHalf, rangeLabel) => {
    if (!periodsInHalf || periodsInHalf.length === 0) return;

    // For Editor & CH: directly navigate to Categories page with clean edition slug (e.g. 2026-10-H1) — NO POPUP!
    if (isEditor || isChUser) {
      const allPeriodIds = periodsInHalf.map((p) => p.id).join(',');
      let editionSlug = periodsInHalf[0].id;
      if (periodsInHalf[0].start_date) {
        const [year, month, day] = periodsInHalf[0].start_date.split('-');
        const halfNum = parseInt(day, 10) <= 15 ? 'H1' : 'H2';
        editionSlug = `${year}-${month}-${halfNum}`;
      }
      navigate(`/categories/${editionSlug}`, {
        state: {
          periodTitle: periodsInHalf[0].title,
          rangeLabel,
          allPeriodIds,
          primaryPeriodId: periodsInHalf[0].id,
          startDate: periodsInHalf[0].start_date,
          endDate: periodsInHalf[0].end_date,
        },
      });
      return;
    }

    // Deduplicate periods by group_name
    const distinctDeptsMap = new Map();
    periodsInHalf.forEach((p) => {
      const key = (p.group_name || 'General').trim().toUpperCase();
      if (!distinctDeptsMap.has(key)) {
        distinctDeptsMap.set(key, p);
      }
    });
    const uniquePeriods = Array.from(distinctDeptsMap.values());

    // For non-admin/non-CH users, if their own group's period is present, open directly
    if (!isEditor && !isChUser) {
      const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();
      const myPeriod = periodsInHalf.find(
        (p) => (p.group_name || '').trim().toUpperCase() === userGrp
      );
      if (myPeriod) {
        navigate(`/categories/${myPeriod.id}`, {
          state: { periodTitle: myPeriod.title, rangeLabel },
        });
        return;
      }
    }

    if (uniquePeriods.length === 1) {
      navigate(`/categories/${uniquePeriods[0].id}`, {
        state: { periodTitle: uniquePeriods[0].title, rangeLabel },
      });
    } else {
      setDeptSelectModal({
        rangeLabel,
        periods: uniquePeriods,
      });
    }
  };

  // On-demand click for empty / un-instantiated half slots
  const handleEmptyHalfClick = async (monthData, halfNum, rangeLabel) => {
    const yr = monthData.year;
    const mo = monthData.monthIndex + 1;
    const padMo = String(mo).padStart(2, '0');
    const lastDay = monthData.lastDayOfMonth;
    const sDate = halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
    const eDate = halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;
    const slotKey = `${yr}-${mo}-${halfNum}`;

    setCreatingHalfKey(slotKey);

    try {
      if (isChUser || isEditor) {
        const centerToEnsure = isEditor
          ? (selectedCenter !== 'all' ? selectedCenter : (allCenters[0] || user?.center))
          : user?.center;

        if (!centerToEnsure) {
          alert('Please select a specific Center from the filter toolbar above to initialize or inspect this period.');
          setCreatingHalfKey(null);
          return;
        }

        const res = await api.post(
          `/periods/ensure-half-center?center=${encodeURIComponent(centerToEnsure)}&start_date=${sDate}&end_date=${eDate}&created_by=${user.id}`
        );

        const ensuredPeriods = res.data || [];
        if (ensuredPeriods.length === 0) {
          alert(`No departments found under center "${centerToEnsure}" to create periods.`);
          setCreatingHalfKey(null);
          return;
        }

        const targetPeriod = ensuredPeriods[0];

        // Update local periods state so the card immediately reflects the newly created periods
        setPeriods((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const newToAdd = ensuredPeriods.filter((p) => !existingIds.has(p.id));
          return [...prev, ...newToAdd];
        });

        const allPeriodIds = (isEditor || isChUser) ? ensuredPeriods.map((p) => p.id).join(',') : null;
        let editionSlug = targetPeriod.id;
        if ((isEditor || isChUser) && targetPeriod.start_date) {
          const [year, month, day] = targetPeriod.start_date.split('-');
          const halfNum = parseInt(day, 10) <= 15 ? 'H1' : 'H2';
          editionSlug = `${year}-${month}-${halfNum}`;
        }
        const targetUrl = (isEditor || isChUser)
          ? `/categories/${editionSlug}`
          : `/categories/${targetPeriod.id}`;

        navigate(targetUrl, {
          state: {
            periodTitle: targetPeriod.title,
            rangeLabel,
            allPeriodIds,
            primaryPeriodId: targetPeriod.id,
            startDate: targetPeriod.start_date,
            endDate: targetPeriod.end_date,
          },
        });
      } else {
        const userGroup = user?.group || user?.group_name || '';
        if (!userGroup) {
          alert('Department/Group information is missing for your account.');
          setCreatingHalfKey(null);
          return;
        }

        const res = await api.post(
          `/periods/ensure-half?group_name=${encodeURIComponent(userGroup)}&start_date=${sDate}&end_date=${eDate}&created_by=${user.id}`
        );

        const period = res.data;
        if (!period || !period.id) {
          alert('Failed to initialize period.');
          setCreatingHalfKey(null);
          return;
        }

        // Update local periods state
        setPeriods((prev) => {
          if (prev.some((p) => p.id === period.id)) return prev;
          return [...prev, period];
        });

        navigate(`/categories/${period.id}`, {
          state: { periodTitle: period.title },
        });
      }
    } catch (err) {
      console.error('Failed to initialize half period:', err);
      alert(err.response?.data?.detail || 'Failed to open newsletter period.');
    } finally {
      setCreatingHalfKey(null);
    }
  };

  // Compute centres list for preview modal filtering
  const previewCenters = useMemo(() => {
    const counts = {};
    previewEntries.forEach((e) => {
      const cName = (
        e.center ||
        previewContributors.find((c) => c.id === e.created_by)?.center ||
        'Main'
      ).trim();
      counts[cName] = (counts[cName] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [previewEntries, previewContributors]);

  const getPhotoUrl = (photo) => {
    if (!photo) return '';
    const photoPath = (photo.file_path || photo.url || '').replace(/\\/g, '/');
    if (photoPath.startsWith('http://') || photoPath.startsWith('https://')) {
      return photoPath;
    }
    return `${baseURL}/${photoPath.replace(/^\/+/, '')}`;
  };

  const handleImgError = (e, photo) => {
    if (!photo) return;
    const rawPath = (photo.file_path || photo.url || '').replace(/\\/g, '/');
    const filename = rawPath.split('/').pop();
    if (!filename) return;
    const fallbackUrl = `${baseURL}/uploads/${filename}`;
    if (e.target.src !== fallbackUrl) {
      e.target.src = fallbackUrl;
    }
  };

  // Open Preview Modal from Period Half Row
  const handleHalfPreviewClick = async (e, periodsInHalf, rangeLabel, monthData, halfNum, publishedUpload = null) => {
    if (e) e.stopPropagation();

    const yr = monthData.year;
    const mo = monthData.monthIndex + 1;
    const padMo = String(mo).padStart(2, '0');
    const lastDay = monthData.lastDayOfMonth;
    const sDate = halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
    const eDate = halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;

    const hasPeriods = periodsInHalf && periodsInHalf.length > 0;
    let targetPeriodIds = [];

    const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();

    if (hasPeriods) {
      if (isEditor || isChUser || isAdmin) {
        targetPeriodIds = periodsInHalf.map((p) => p.id);
      } else {
        const myPeriod = periodsInHalf.find(
          (p) => (p.group_name || '').trim().toUpperCase() === userGrp
        );
        if (myPeriod) {
          targetPeriodIds = [myPeriod.id];
        } else {
          targetPeriodIds = periodsInHalf.map((p) => p.id);
        }
      }
    }

    setPreviewPeriodMeta({
      rangeLabel,
      title: hasPeriods && periodsInHalf[0]?.title ? periodsInHalf[0].title : `Newsletter Edition: ${rangeLabel}`,
      periodIds: targetPeriodIds,
      sDate,
      eDate,
      monthData,
      halfNum,
      periodsInHalf: periodsInHalf || [],
      publishedUpload,
    });
    setCompareMode(false);
    setPdfMatches({});
    setActivePdfPage(null);
    setLoadingPdfMatches(false);

    setShowPeriodPreviewModal(true);
    setSelectedCenterFilter('all');
    setSelectedContributorId('all');
    setLoadingPreviewData(true);

    if (publishedUpload && sDate && eDate) {
      api.get(`/newsletter-upload/matches?start_date=${sDate}&end_date=${eDate}`)
        .then((res) => {
          if (res.data) setPdfMatches(res.data);
        })
        .catch((err) => console.warn('Could not pre-load PDF matches:', err));
    }

    if (targetPeriodIds.length === 0) {
      setPreviewEntries([]);
      setPreviewCategories([]);
      setPreviewContributors([]);
      setLoadingPreviewData(false);
      return;
    }

    try {
      const periodIdParam = targetPeriodIds.join(',');
      const canViewAll = isEditor || isChUser || isGhUser || isAdmin;

      let entriesUrl = `/entries/?period_id=${periodIdParam}`;
      if (!canViewAll && user?.id) {
        entriesUrl += `&created_by=${user.id}`;
      }

      const [catsRes, entriesRes, contribsRes] = await Promise.all([
        api.get(`/categories/?period_id=${periodIdParam}`),
        api.get(entriesUrl),
        api.get(`/periods/${periodIdParam}/contributors`).catch(() => ({ data: [] })),
      ]);

      const allCats = catsRes.data || [];
      const allEntries = entriesRes.data || [];
      let allContribs = contribsRes.data || [];

      if (!canViewAll && user?.id) {
        allContribs = allContribs.filter((c) => c.id === user.id);
        if (allContribs.length === 0) {
          allContribs = [
            {
              id: user.id,
              name: user.name || user.email || 'You',
              role: user.role,
              designation: user.designation,
              entry_count: allEntries.length,
            },
          ];
        }
        setSelectedContributorId(user.id);
      } else {
        setSelectedContributorId('all');
      }

      setPreviewCategories(allCats);
      setPreviewEntries(allEntries);
      setPreviewContributors(allContribs);
    } catch (err) {
      console.error('Failed to load period preview:', err);
      setPreviewEntries([]);
      setPreviewCategories([]);
      setPreviewContributors([]);
    } finally {
      setLoadingPreviewData(false);
    }
  };

  const handleEmptyHalfPreviewClick = (e, monthData, halfNum, rangeLabel, publishedUpload = null) => {
    handleHalfPreviewClick(e, [], rangeLabel, monthData, halfNum, publishedUpload);
  };

  const handleToggleCompare = async () => {
    const nextMode = !compareMode;
    setCompareMode(nextMode);
    if (nextMode) {
      if (previewPeriodMeta?.publishedUpload && Object.keys(pdfMatches).length === 0) {
        setLoadingPdfMatches(true);
        try {
          const res = await api.get(
            `/newsletter-upload/matches?start_date=${previewPeriodMeta.sDate}&end_date=${previewPeriodMeta.eDate}`
          );
          if (res.data) {
            setPdfMatches(res.data);
            const firstMatched = previewEntries.find(
              (entry) => res.data[entry.id]?.status === 'included' && res.data[entry.id]?.page_no
            );
            if (firstMatched) {
              setActivePdfPage(res.data[firstMatched.id].page_no);
            }
          }
        } catch (err) {
          console.error('Error fetching PDF matches:', err);
        } finally {
          setLoadingPdfMatches(false);
        }
      } else if (Object.keys(pdfMatches).length > 0 && !activePdfPage) {
        const firstMatched = previewEntries.find(
          (entry) => pdfMatches[entry.id]?.status === 'included' && pdfMatches[entry.id]?.page_no
        );
        if (firstMatched) {
          setActivePdfPage(pdfMatches[firstMatched.id].page_no);
        }
      }
    }
  };

  // Open Department Selection Modal to Download
  const handleHalfDownloadClick = (e, periodsInHalf, rangeLabel, monthData, halfNum) => {
    if (e) e.stopPropagation();
    if (!periodsInHalf || periodsInHalf.length === 0) return;

    if (isChUser || isEditor) {
      const targetCenter = isEditor ? selectedCenter : user?.center;
      const yr = monthData.year;
      const mo = monthData.monthIndex + 1;
      const padMo = String(mo).padStart(2, '0');
      const lastDay = monthData.lastDayOfMonth;
      const sDate = halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
      const eDate = halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;
      executeDownloadCombinedDocx({
        center: targetCenter,
        group_name: selectedGroup,
        start_date: sDate,
        end_date: eDate,
      });
      return;
    }

    const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();
    const myPeriod = periodsInHalf.find(
      (p) => (p.group_name || '').trim().toUpperCase() === userGrp
    );
    if (myPeriod) {
      handleOpenDownloadModal(e, myPeriod);
      return;
    }

    // Deduplicate by group_name
    const distinctDeptsMap = new Map();
    periodsInHalf.forEach((p) => {
      const key = (p.group_name || 'General').trim().toUpperCase();
      if (!distinctDeptsMap.has(key)) {
        distinctDeptsMap.set(key, p);
      }
    });
    const uniquePeriods = Array.from(distinctDeptsMap.values());

    if (uniquePeriods.length === 1) {
      handleOpenDownloadModal(e, uniquePeriods[0]);
    } else {
      setDownloadSelectModal({
        rangeLabel,
        monthData,
        halfNum,
        periods: uniquePeriods,
      });
    }
  };

  // Download for empty / un-instantiated half slots
  const handleEmptyHalfDownloadClick = async (e, monthData, halfNum, rangeLabel) => {
    if (e) e.stopPropagation();

    const yr = monthData.year;
    const mo = monthData.monthIndex + 1;
    const padMo = String(mo).padStart(2, '0');
    const lastDay = monthData.lastDayOfMonth;
    const sDate = halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
    const eDate = halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;

    if (isChUser || isEditor) {
      const targetCenter = isEditor ? selectedCenter : user?.center;
      executeDownloadCombinedDocx({
        center: targetCenter,
        group_name: selectedGroup,
        start_date: sDate,
        end_date: eDate,
      });
      return;
    }

    const userGroup = user?.group || user?.group_name || '';
    if (!userGroup) {
      alert('Department information missing.');
      return;
    }

    const slotKey = `dl-${yr}-${mo}-${halfNum}`;
    setDownloadingId(slotKey);
    try {
      const res = await api.post(
        `/periods/ensure-half?group_name=${encodeURIComponent(userGroup)}&start_date=${sDate}&end_date=${eDate}&created_by=${user.id}`
      );
      const p = res.data;
      if (p) {
        handleOpenDownloadModal(e, p);
      }
    } catch (err) {
      console.error('Failed to prepare period for download:', err);
      alert(err.response?.data?.detail || 'Failed to prepare download.');
    } finally {
      setDownloadingId(null);
    }
  };

  // Render function for a Half Row inside a Month Card (strictly 1 row per half: H1 or H2)
  const renderHalfRow = (monthData, halfNum) => {
    const periodsInHalf = halfNum === 1 ? monthData.half1 : monthData.half2;
    const hasPeriods = Array.isArray(periodsInHalf) && periodsInHalf.length > 0;

    const yr = monthData.year;
    const mo = monthData.monthIndex + 1;
    const padMo = String(mo).padStart(2, '0');
    const startDay = halfNum === 1 ? 1 : 16;
    const endDay = halfNum === 1 ? 15 : monthData.lastDayOfMonth;
    const sDate = halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
    const eDate = halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(endDay).padStart(2, '0')}`;
    const rangeLabel = `${monthData.monthAbbrev} ${startDay} – ${monthData.monthAbbrev} ${endDay}`;
    const cycleKey = `${sDate}_${eDate}`;

    // Look up published upload for this cycle
    const publishedUpload =
      publishedUploads[cycleKey] ||
      (hasPeriods ? periodsInHalf.find((p) => p.newsletter_upload)?.newsletter_upload : null);

    if (hasPeriods) {
      const allFinalized = periodsInHalf.every((p) => p.edit === false);
      const isAnyDownloading = periodsInHalf.some((p) => downloadingId === p.id);

      // Check if logged-in GH has a period in this half
      const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();
      const myGhPeriod = isGhUser
        ? periodsInHalf.find((p) => (p.group_name || '').trim().toUpperCase() === userGrp || !p.group_name)
        : null;

      const rowTooltip = isEditor
        ? `Period: ${rangeLabel} (${periodsInHalf.length} department${periodsInHalf.length > 1 ? 's' : ''}). Click to view all department categories.`
        : periodsInHalf.length > 1
          ? `${periodsInHalf.length} departments (${periodsInHalf.map((p) => p.group_name).filter(Boolean).join(', ')}). Click to select department.`
          : `Period: ${rangeLabel}${periodsInHalf[0]?.group_name ? ` (${periodsInHalf[0].group_name})` : ''}. Click to view categories.`;

      return (
        <div
          className="half-row clickable"
          onClick={() => handleHalfRowClick(periodsInHalf, rangeLabel)}
          title="Click to open categories"
        >
          {/* Left side: Date Range */}
          <div className="half-left-meta">
            <span className="half-date-label">
              {rangeLabel}
            </span>
          </div>

          {/* Right side: Action Buttons */}
          <div className="half-actions-group">
            {/* Preview Eye Button */}
            <button
              type="button"
              className="action-icon-btn preview"
              onClick={(e) => handleHalfPreviewClick(e, periodsInHalf, rangeLabel, monthData, halfNum, publishedUpload)}
              title="Preview entries"
              aria-label="Preview newsletter entries"
            >
              <IconEye size={15} />
            </button>

            {/* Download DOCX Button */}
            <button
              type="button"
              className="action-icon-btn download"
              onClick={(e) => handleHalfDownloadClick(e, periodsInHalf, rangeLabel, monthData, halfNum)}
              title="Download Word (.docx)"
              disabled={isAnyDownloading}
              aria-label="Download newsletter docx"
            >
              {isAnyDownloading ? (
                <IconLoader2 size={15} className="animate-spin text-blue-600" />
              ) : (
                <IconDownload size={15} />
              )}
            </button>

            {/* Open Button */}
            <button
              type="button"
              className="open-categories-pill"
              onClick={(e) => {
                e.stopPropagation();
                handleHalfRowClick(periodsInHalf, rangeLabel);
              }}
              title="Open"
            >
              <span>Open</span>
              <IconChevronRight size={13} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      );
    } else {
      const isCreating = creatingHalfKey === `${monthData.year}-${monthData.monthIndex + 1}-${halfNum}`;
      const isDownloading = downloadingId === `dl-${monthData.year}-${monthData.monthIndex + 1}-${halfNum}`;

      return (
        <div
          className="half-row clickable"
          onClick={() => handleEmptyHalfClick(monthData, halfNum, rangeLabel)}
          title="Click to open categories"
        >
          {/* Left side: Date Range */}
          <div className="half-left-meta">
            <span className="half-date-label">
              {rangeLabel}
            </span>
          </div>

          {/* Right side: Actions */}
          <div className="half-actions-group">
            {/* Preview Eye Button */}
            <button
              type="button"
              className="action-icon-btn preview"
              onClick={(e) => handleEmptyHalfPreviewClick(e, monthData, halfNum, rangeLabel, publishedUpload)}
              title="Preview entries"
              aria-label="Preview newsletter entries"
            >
              <IconEye size={15} />
            </button>

            {/* Download DOCX Button */}
            <button
              type="button"
              className="action-icon-btn download"
              onClick={(e) => handleEmptyHalfDownloadClick(e, monthData, halfNum, rangeLabel)}
              title="Download Word (.docx)"
              disabled={isDownloading || isCreating}
              aria-label="Download newsletter docx"
            >
              {isDownloading ? (
                <IconLoader2 size={15} className="animate-spin text-blue-600" />
              ) : (
                <IconDownload size={15} />
              )}
            </button>

            {/* Open Button */}
            <button
              type="button"
              className="open-categories-pill"
              onClick={(e) => {
                e.stopPropagation();
                handleEmptyHalfClick(monthData, halfNum, rangeLabel);
              }}
              title="Open"
            >
              {isCreating ? (
                <IconLoader2 size={13} className="animate-spin text-blue-600" />
              ) : (
                <>
                  <span>Open</span>
                  <IconChevronRight size={13} strokeWidth={2.5} />
                </>
              )}
            </button>
          </div>
        </div>
      );
    }
  };

  const activeYearForGrouping = selectedGridYear || selectedFilterYear || currentYearStr;
  const gridYear = parseInt(activeYearForGrouping, 10) || curYr;
  const gridYearStart = `${gridYear}-01-01`;
  const gridYearEnd = `${gridYear}-12-31`;

  // Static 12-month calendar grid: always generates all 12 months (Jan-Dec) for the selected calendar year
  const monthCardsList = groupPeriodsIntoMonthCards(
    periods,
    gridYearStart,
    gridYearEnd
  );

  const fromMonthIndex = parseInt(selectedFromMonth, 10) - 1;
  const fromMonthName = MONTH_NAMES_ABBREV[fromMonthIndex] || 'Jan';
  const fromDisplayValue = `${fromMonthName} ${selectedFromYear}`;

  const toMonthIndex = parseInt(selectedToMonth, 10) - 1;
  const toMonthName = MONTH_NAMES_ABBREV[toMonthIndex] || 'Dec';
  const toDisplayValue = `${toMonthName} ${selectedToYear}`;

  const renderMonthYearPickerPopup = (target) => {
    const currentSelectedYear = target === 'FROM' ? parseInt(selectedFromYear, 10) : parseInt(selectedToYear, 10);
    const currentSelectedMonth = target === 'FROM' ? parseInt(selectedFromMonth, 10) : parseInt(selectedToMonth, 10);

    // Validation: For TO picker, only reflect years from selectedFromYear up to current year (newest first)
    const selectableYearsForTarget = target === 'TO'
      ? (() => {
        const fromY = parseInt(selectedFromYear, 10) || curYr;
        const list = [];
        for (let y = curYr; y >= fromY; y--) {
          list.push(y);
        }
        return list.length > 0 ? list : [curYr];
      })()
      : selectablePickerYears;

    return (
      <div
        ref={pickerRef}
        className="month-year-picker-popup"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 'calc(100% + 6px)',
          left: target === 'TO' ? 'auto' : 0,
          right: target === 'TO' ? 0 : 'auto',
          width: '280px',
          borderRadius: '8px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          zIndex: 1000,
          padding: '12px',
          boxSizing: 'border-box',
          textAlign: 'left',
        }}
      >
        {pickerStep === 1 ? (
          /* Step 1 - Years */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: '700',
                color: 'var(--text-body, #64748b)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '2px',
              }}
            >
              Select Year
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '8px',
              }}
            >
              {selectableYearsForTarget.map((y) => {
                const isSelected = currentSelectedYear === y;
                return (
                  <button
                    key={y}
                    type="button"
                    className={`picker-cell-btn ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      setPickerTempYear(y);
                      setPickerStep(2);
                    }}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Step 2 - Months */
          <div>
            {/* Top row: "‹ Years" on left and year in centre */}
            <div
              className="picker-header-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '10px',
                paddingBottom: '8px',
              }}
            >
              <button
                type="button"
                onClick={() => setPickerStep(1)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '4px 6px',
                  color: '#2563eb',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  borderRadius: '4px',
                  outline: 'none',
                }}
              >
                ‹ Years
              </button>
              <span style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-heading, #0f172a)' }}>
                {pickerTempYear}
              </span>
              <span style={{ width: '48px' }} />
            </div>

            {/* Grid of 3 columns x 4 rows: Jan to Dec */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '6px',
              }}
            >
              {MONTH_NAMES_ABBREV.map((mName, idx) => {
                const monthNum = idx + 1;
                const isFuture = pickerTempYear > curYr;
                const isEarlierThanFrom = (
                  target === 'TO' &&
                  pickerTempYear === parseInt(selectedFromYear, 10) &&
                  monthNum < parseInt(selectedFromMonth, 10)
                );
                const isDisabled = isFuture || isEarlierThanFrom;
                const isSelected = (currentSelectedYear === pickerTempYear && currentSelectedMonth === monthNum);

                return (
                  <button
                    key={mName}
                    type="button"
                    disabled={isDisabled}
                    className={`picker-cell-btn ${isSelected ? 'selected' : ''} ${isDisabled ? 'disabled' : ''}`}
                    onClick={() => {
                      if (isDisabled) return;
                      if (target === 'FROM') {
                        handleSelectFrom(pickerTempYear, monthNum);
                      } else {
                        handleSelectTo(pickerTempYear, monthNum);
                      }
                      setActivePicker(null);
                    }}
                  >
                    {mName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="periods-page">
      {/* 1. Hero Overview Header */}
      <div className="periods-hero">
        <div className="periods-hero-title-group">
          <h2>
            <IconCalendarEvent size={26} style={{ color: '#2563eb' }} />
            <span>The Science of Making</span>
          </h2>
          <p>
            {isEditor ? (
              <span className="role-badge role-admin" style={{ padding: '3px 10px', fontSize: '0.78rem' }}>
                <IconShield size={14} />
                System Administrator
              </span>
            ) : isChUser ? (
              <span className="role-badge" style={{ backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a', padding: '3px 10px', fontSize: '0.78rem' }}>
                <IconBuilding size={14} />
                Centre Head (CH) • {user.center || 'Center'}
              </span>
            ) : isGhUser ? (
              <span className="role-badge" style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '3px 10px', fontSize: '0.78rem', fontWeight: '700' }}>
                <IconShield size={14} />
                Group Head (GH) • {user.group || user.group_name || 'Group'}
              </span>
            ) : (
              <>
                <span>Department:</span>
                <span className="group-badge-hero">
                  <IconUsersGroup size={13} />
                  {user.group || user.group_name || 'General'}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Live Overview Stats */}
        {(isEditor || isChUser) && (
          <div className="periods-stats-strip">
            {isEditor && (
              <div className="stat-pill">
                <div className="stat-pill-icon blue" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
                  <IconBuilding size={18} />
                </div>
                <div className="stat-pill-info">
                  <span className="stat-pill-count">{allCenters.length}</span>
                  <span className="stat-pill-label">Centers</span>
                </div>
              </div>
            )}

            {isChUser && (
              <div className="stat-pill">
                <div className="stat-pill-icon blue" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
                  <IconUsersGroup size={18} />
                </div>
                <div className="stat-pill-info">
                  <span className="stat-pill-count">{centerGroups.length}</span>
                  <span className="stat-pill-label">Departments</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 1.4 Unified Filter Toolbar (For All Roles) */}
      <div className="unified-filter-card">
        {/* Left: All Filter Capsules in One Clean Compact Row */}
        <div className="unified-filter-group">
          {/* Center Dropdown (Admin/Editor only) */}
          {isEditor && (
            <div className={`filter-capsule ${selectedCenter !== 'all' ? 'active-filter' : ''}`}>
              <span className="filter-capsule-label">
                <IconBuilding size={14} style={{ color: selectedCenter !== 'all' ? '#2563eb' : '#64748b' }} />
                Center
              </span>
              <select
                className="filter-capsule-select"
                value={selectedCenter}
                onChange={(e) => handleSelectCenter(e.target.value)}
                style={{ minWidth: '85px', maxWidth: '125px' }}
              >
                <option value="all">All Centers ({allCenters.length})</option>
                {allCenters.map((cName) => (
                  <option key={cName} value={cName}>
                    {cName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Department Filter (Admin & CH: Select dropdown) */}
          {(isEditor || isChUser) && (
            <div className={`filter-capsule ${selectedGroup !== 'all' ? 'active-filter' : ''}`}>
              <span className="filter-capsule-label">
                <IconUsersGroup size={14} style={{ color: selectedGroup !== 'all' ? '#1e40af' : '#64748b' }} />
                Dept{isChUser ? ` (${user?.center || 'Center'})` : ''}
              </span>
              <select
                className="filter-capsule-select"
                value={selectedGroup}
                onChange={(e) => {
                  const grp = e.target.value;
                  setSelectedGroup(grp);
                  const targetCenter = isEditor ? selectedCenter : user?.center;
                  fetchPeriods(filterMode, selectedFilterYear, selectedFilterMonth, grp, targetCenter, 'range', selectedFromYear, selectedToYear);
                  fetchAvailableYears(grp, targetCenter);
                  fetchAvailableCategories(grp, targetCenter);
                }}
                style={{ minWidth: '85px', maxWidth: '125px' }}
              >
                <option value="all">
                  All Depts {centerGroups.length > 0 ? `(${centerGroups.length})` : ''}
                </option>
                {centerGroups.map((grp) => (
                  <option key={grp} value={grp}>
                    {grp}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Category Filter Combobox (Search-as-you-type) */}
          <div
            className={`filter-capsule filter-capsule-combobox ${selectedFilterCategory !== 'all' ? 'active-filter' : ''} ${categoryDropdownOpen ? 'open' : ''}`}
            ref={categoryDropdownRef}
          >
            <span className="filter-capsule-label">
              <IconFileText size={14} style={{ color: selectedFilterCategory !== 'all' ? '#1e40af' : '#64748b' }} />
              Category
            </span>
            <button
              type="button"
              className="filter-capsule-trigger"
              onClick={() => {
                setCategoryDropdownOpen((prev) => !prev);
                setCategorySearchQuery('');
              }}
              title="Filter by category"
            >
              <span className="filter-trigger-text">
                {selectedFilterCategory === 'all' ? 'All Categories' : selectedFilterCategory}
              </span>
              <IconChevronDown size={13} className={`chevron-indicator ${categoryDropdownOpen ? 'rotated' : ''}`} />
            </button>

            {/* Searchable Popover Menu */}
            {categoryDropdownOpen && (
              <div className="category-combobox-popover" onClick={(e) => e.stopPropagation()}>
                <div className="category-search-box">
                  <IconSearch size={14} className="category-search-icon" />
                  <input
                    ref={categorySearchInputRef}
                    type="text"
                    className="category-search-input"
                    placeholder="Search category..."
                    value={categorySearchQuery}
                    onChange={(e) => setCategorySearchQuery(e.target.value)}
                  />
                  {categorySearchQuery && (
                    <button
                      type="button"
                      className="category-search-clear"
                      onClick={() => setCategorySearchQuery('')}
                      title="Clear search"
                    >
                      <IconX size={12} />
                    </button>
                  )}
                </div>

                <div className="category-options-list">
                  {/* All Categories Option */}
                  {(!categorySearchQuery || 'all categories'.includes(categorySearchQuery.toLowerCase())) && (
                    <div
                      className={`category-option-item ${selectedFilterCategory === 'all' ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedFilterCategory('all');
                        setCategoryDropdownOpen(false);
                        setCategorySearchQuery('');
                      }}
                    >
                      <span className="category-option-label">All Categories</span>
                      {selectedFilterCategory === 'all' && <IconCheck size={14} className="category-check-icon" />}
                    </div>
                  )}

                  {/* Filtered Category Items */}
                  {filteredCategories.map((cat) => {
                    const isSelected = selectedFilterCategory.toLowerCase() === cat.name.toLowerCase();
                    return (
                      <div
                        key={cat.id || cat.name}
                        className={`category-option-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedFilterCategory(cat.name);
                          setCategoryDropdownOpen(false);
                          setCategorySearchQuery('');
                        }}
                      >
                        <span className="category-option-label">{cat.name}</span>
                        {isSelected && <IconCheck size={14} className="category-check-icon" />}
                      </div>
                    );
                  })}

                  {filteredCategories.length === 0 &&
                    categorySearchQuery &&
                    !'all categories'.includes(categorySearchQuery.toLowerCase()) && (
                      <div className="category-no-results">
                        No matching categories
                      </div>
                    )}
                </div>
              </div>
            )}
          </div>

          {/* Year & Month Range Filter Capsule: FROM [Field] → TO [Field] */}
          <div
            className={`filter-capsule filter-date-range-capsule ${selectedFromYear !== defaultFromYear || selectedToYear !== defaultToYear || selectedFromMonth !== defaultFromMonth || selectedToMonth !== defaultToMonth ? 'active-filter' : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '38px',
              padding: '4px 10px',
              borderRadius: '4px',
              position: 'relative',
            }}
          >
            <IconCalendar size={15} className="filter-calendar-icon" />

            {/* FROM Section */}
            <span className="filter-range-label">
              FROM
            </span>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className={`filter-date-btn ${activePicker === 'FROM' ? 'active' : ''}`}
                data-picker-trigger="FROM"
                onClick={() => handleTogglePicker('FROM')}
                title="Select FROM date"
              >
                <span>{fromDisplayValue}</span>
                <IconChevronDown size={13} className="filter-chevron-icon" />
              </button>
              {activePicker === 'FROM' && renderMonthYearPickerPopup('FROM')}
            </div>

            {/* Separator Arrow */}
            <span className="filter-arrow-sep">
              →
            </span>

            {/* TO Section */}
            <span className="filter-range-label">
              TO
            </span>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className={`filter-date-btn ${activePicker === 'TO' ? 'active' : ''}`}
                data-picker-trigger="TO"
                onClick={() => handleTogglePicker('TO')}
                title="Select TO date"
              >
                <span>{toDisplayValue}</span>
                <IconChevronDown size={13} className="filter-chevron-icon" />
              </button>
              {activePicker === 'TO' && renderMonthYearPickerPopup('TO')}
            </div>
          </div>
        </div>

        {/* Right: Actions (Reset & Download DOCX) */}
        <div className="unified-filter-actions">
          {/* Reset Filter Button */}
          {(selectedCenter !== (isEditor ? 'all' : user?.center || 'all') || selectedGroup !== 'all' || selectedFilterCategory !== 'all' || selectedFromYear !== defaultFromYear || selectedToYear !== defaultToYear || selectedFromMonth !== defaultFromMonth || selectedToMonth !== defaultToMonth) && (
            <button
              type="button"
              className="filter-clear-btn"
              onClick={handleResetAllFilters}
              title="Reset filters"
            >
              <IconRotateClockwise size={13} />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            className="filter-export-btn"
            disabled={downloadingCombined}
            onClick={() => {
              const userDept = user?.group || user?.group_name || '';
              const grp = (!isEditor && !isChUser && userDept) ? userDept : (selectedGroup || 'all');
              const ctr = isEditor ? selectedCenter : (user?.center || 'all');
              const cat = selectedFilterCategory !== 'all' ? selectedFilterCategory : null;

              const sPad = String(selectedFromMonth).padStart(2, '0');
              const ePad = String(selectedToMonth).padStart(2, '0');
              const lastDay = new Date(parseInt(selectedToYear, 10), parseInt(selectedToMonth, 10), 0).getDate();
              const sDate = `${selectedFromYear}-${sPad}-01`;
              const eDate = `${selectedToYear}-${ePad}-${String(lastDay).padStart(2, '0')}`;

              executeDownloadCombinedDocx({
                center: ctr,
                group_name: grp,
                category: cat,
                start_date: sDate,
                end_date: eDate,
              });
            }}
            title="Download Word (.docx)"
          >
            {downloadingCombined ? (
              <>
                <IconLoader2 size={15} className="animate-spin" />
                <span>Preparing download...</span>
              </>
            ) : (
              <>
                <IconDownload size={15} strokeWidth={2.2} />
                <span>Download (.docx)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 1.6 Interactive Breadcrumb & 1-Click Back Navigation Strip */}
      {isEditor && (selectedCenter !== 'all' || selectedGroup !== 'all') && (
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
          }}
        >
          {/* Left: Interactive Breadcrumb Path */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
            <button
              type="button"
              onClick={() => handleSelectCenter('all')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: 'none',
                border: 'none',
                color: selectedCenter === 'all' ? '#0f172a' : '#2563eb',
                fontWeight: selectedCenter === 'all' ? '700' : '600',
                cursor: selectedCenter === 'all' ? 'default' : 'pointer',
                padding: '3px 6px',
                borderRadius: '6px',
              }}
              title="Return to Centers Directory"
            >
              <IconHome size={15} />
              <span>Centers</span>
            </button>
            <IconChevronRight size={14} style={{ color: '#94a3b8' }} />

            {selectedCenter !== 'all' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedGroup !== 'all') {
                      setSelectedGroup('all');
                      fetchPeriods(filterMode, selectedFilterYear, selectedFilterMonth, 'all', selectedCenter);
                      fetchAvailableYears('all', selectedCenter);
                      fetchAvailableCategories('all', selectedCenter);
                    }
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'none',
                    border: 'none',
                    color: selectedGroup === 'all' ? '#0f172a' : '#2563eb',
                    fontWeight: selectedGroup === 'all' ? '700' : '600',
                    cursor: selectedGroup === 'all' ? 'default' : 'pointer',
                    padding: '3px 6px',
                    borderRadius: '6px',
                  }}
                  title={selectedGroup !== 'all' ? `View all ${selectedCenter} departments` : ''}
                >
                  <IconBuilding size={15} />
                  <span>{selectedCenter} Center</span>
                </button>
                {selectedGroup !== 'all' && (
                  <IconChevronRight size={14} style={{ color: '#94a3b8' }} />
                )}
              </>
            )}

            {selectedGroup !== 'all' && (
              <span style={{ fontWeight: '700', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <IconFolder size={15} style={{ color: '#2563eb' }} />
                <span>{selectedGroup} Department</span>
              </span>
            )}
          </div>

          {/* Right: Quick 1-Click Back Button */}
          <div>
            {selectedGroup !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedGroup('all');
                  fetchPeriods(filterMode, selectedFilterYear, selectedFilterMonth, 'all', selectedCenter);
                  fetchAvailableYears('all', selectedCenter);
                  fetchAvailableCategories('all', selectedCenter);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#eff6ff';
                  e.currentTarget.style.borderColor = '#93c5fd';
                  e.currentTarget.style.color = '#1d4ed8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.color = '#334155';
                }}
                title={`Back to ${selectedCenter} department list`}
              >
                <IconArrowLeft size={15} />
                <span>Back to {selectedCenter !== 'all' ? `${selectedCenter} ` : ''}Departments</span>
              </button>
            ) : selectedCenter !== 'all' ? (
              <button
                type="button"
                onClick={() => handleSelectCenter('all')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#eff6ff';
                  e.currentTarget.style.borderColor = '#93c5fd';
                  e.currentTarget.style.color = '#1d4ed8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.color = '#334155';
                }}
                title="Back to Centers Directory"
              >
                <IconArrowLeft size={15} />
                <span>Back to Centers</span>
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* 2. Control & Filter Panel */}
      <div className="periods-control-panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        {/* Quick Year Pill Selectors */}
        <div className="periods-quick-years" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="quick-year-label">Select Year:</span>

          {topThreeYears.map((yr) => {
            const isSelected = selectedFilterYear === String(yr);
            return (
              <button
                key={yr}
                type="button"
                className={`year-tab-btn ${isSelected ? 'active' : ''}`}
                onClick={() => {
                  setSelectedFilterYear(String(yr));
                }}
              >
                <span>{yr}</span>
              </button>
            );
          })}

          {/* More Years Dropdown Selector */}
          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <select
              className={`year-tab-btn ${moreYearsList.includes(parseInt(selectedFilterYear, 10)) ? 'active' : ''}`}
              value={moreYearsList.includes(parseInt(selectedFilterYear, 10)) ? String(selectedFilterYear) : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                setSelectedFilterYear(String(val));
              }}
              style={{
                cursor: 'pointer',
                outline: 'none',
                appearance: 'auto',
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '0.84rem',
                fontWeight: '600',
              }}
            >
              <option value="" disabled style={{ backgroundColor: '#ffffff', color: '#64748b' }}>
                {moreYearsList.includes(parseInt(selectedFilterYear, 10))
                  ? `Year: ${selectedFilterYear}`
                  : 'More Years...'}
              </option>
              {moreYearsList.map((yr) => (
                <option key={yr} value={yr} style={{ backgroundColor: '#ffffff', color: '#1e293b' }}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Central View Published Newsletters Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {!isEditor && (
            <button
              type="button"
              className="editor-calendar-portal-btn"
              onClick={() => {
                setCalendarSelectedYear(selectedFilterYear || currentYearStr);
                setShowPublishedNewslettersModal(true);
              }}
              title="View Published Issues"
            >
              <IconFileText size={15} strokeWidth={2.4} />
              <span>Published Issues</span>
            </button>
          )}

          {isEditor && (
            <button
              type="button"
              onClick={() => {
                setCalendarSelectedYear(selectedFilterYear || currentYearStr);
                const moNum = selectedFilterMonth ? parseInt(selectedFilterMonth, 10) - 1 : new Date().getMonth();
                setSelectedCalendarMonthIndex(moNum >= 0 && moNum <= 11 ? moNum : new Date().getMonth());
                setShowPublicationCalendarModal(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontSize: '0.8rem',
                fontWeight: '600',
                cursor: 'pointer',
              }}
              title="Editor Upload Timetable"
            >
              <IconUpload size={14} />
              <span>Upload PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Content: Month Cards Grid */}
      {loading ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <IconLoader2 size={32} className="animate-spin text-blue-600" />
          <p style={{ color: '#64748b', fontSize: '0.9rem', fontWeight: '600' }}>
            Loading newsletter periods...
          </p>
        </div>
      ) : error ? (
        <div className="error-message">{error}</div>
      ) : monthCardsList.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <IconCalendar size={36} style={{ color: '#94a3b8' }} />
          <h4 style={{ margin: 0, color: '#0f172a', fontSize: '1rem' }}>
            No newsletter periods found
          </h4>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
            There are no records matching your current filter selection.
          </p>
        </div>
      ) : (new Set(monthCardsList.map(m => m.year)).size > 1) ? (
        /* Multi-Year Grouped View with Year Section Headers */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
          {(() => {
            const monthsByYear = monthCardsList.reduce((acc, monthCard) => {
              const yr = String(monthCard.year);
              if (!acc[yr]) acc[yr] = [];
              acc[yr].push(monthCard);
              return acc;
            }, {});
            const sortedYearsList = Object.keys(monthsByYear).sort((a, b) => a - b);

            return sortedYearsList.map((yr) => (
              <div key={yr}>
                {/* Year Section Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    marginBottom: '16px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.88rem',
                      fontWeight: '800',
                      color: '#1d4ed8',
                      backgroundColor: '#eff6ff',
                      padding: '4px 14px',
                      borderRadius: '8px',
                      border: '1px solid #bfdbfe',
                      boxShadow: '0 1px 3px rgba(37, 99, 235, 0.1)',
                    }}
                  >
                    Year {yr}
                  </span>
                  <div style={{ flex: 1, height: '1px', backgroundColor: '#e2e8f0' }} />
                </div>

                {/* Grid for Year */}
                <div className="month-cards-grid">
                  {monthsByYear[yr].map((monthData) => {
                    const blockClass = getMonthBlockClass(monthData.monthIndex);
                    return (
                      <div key={monthData.yearMonthStr} className={`month-card ${blockClass}`}>
                        <div className="month-card-header">
                          <h4 className="month-card-title">
                            <IconCalendarEvent size={18} className="month-card-icon" />
                            <span>{monthData.monthName}</span>
                          </h4>
                        </div>

                        <div className="month-card-body">
                          {monthData.h1Overlaps && renderHalfRow(monthData, 1)}
                          {monthData.h1Overlaps && monthData.h2Overlaps && <div className="row-separator" />}
                          {monthData.h2Overlaps && renderHalfRow(monthData, 2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ));
          })()}
        </div>
      ) : (
        /* Standard Month Cards Grid (Single Department / Specific Filtered View) */
        <div className="month-cards-grid">
          {monthCardsList.map((monthData) => {
            const blockClass = getMonthBlockClass(monthData.monthIndex);
            return (
              <div key={monthData.yearMonthStr} className={`month-card ${blockClass}`}>
                <div className="month-card-header">
                  <h4 className="month-card-title">
                    <IconCalendarEvent size={18} className="month-card-icon" />
                    <span>{monthData.monthName}</span>
                  </h4>
                </div>

                <div className="month-card-body">
                  {monthData.h1Overlaps && renderHalfRow(monthData, 1)}
                  {monthData.h1Overlaps && monthData.h2Overlaps && <div className="row-separator" />}
                  {monthData.h2Overlaps && renderHalfRow(monthData, 2)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Department Selection Modal to View Categories */}
      {deptSelectModal && (
        <div
          className="modal-backdrop"
          onClick={() => setDeptSelectModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10005,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '460px',
              width: '100%',
              boxShadow: '0 20px 32px -4px rgba(0,0,0,0.18)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              animation: 'profilePopIn 0.16s ease-out',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconUsersGroup size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '800', color: '#0f172a' }}>
                    Select Department to Open
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    {deptSelectModal.rangeLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDeptSelectModal(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '4px',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Modal Body: List of Departments */}
            <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
              {deptSelectModal.periods.map((period) => {
                const isFinalized = period.edit === false;
                const pCenter = (period.center || (isEditor ? selectedCenter : user?.center) || '').trim().toUpperCase();
                const pDept = (period.group_name || '').trim().toUpperCase();
                const ghUser = (pCenter && pCenter !== 'ALL')
                  ? (ghMapByGroup[`${pCenter}_${pDept}`] || ghMapByGroup[pDept])
                  : ghMapByGroup[pDept];
                const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();
                const ghName = ghUser?.name?.trim() || (isGhUser && userGrp === pDept ? user.name?.trim() : '');

                return (
                  <div
                    key={period.id}
                    onClick={() => {
                      setDeptSelectModal(null);
                      navigate(`/categories/${period.id}`, {
                        state: { periodTitle: period.title, rangeLabel: deptSelectModal.rangeLabel },
                      });
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#eff6ff';
                      e.currentTarget.style.borderColor = '#93c5fd';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#ffffff';
                      e.currentTarget.style.borderColor = '#e2e8f0';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <IconBuilding size={16} />
                      </div>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '0.9rem', fontWeight: '700', color: '#0f172a' }}>
                          {period.group_name || 'General'}
                        </h4>
                        {ghName && (
                          <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                            Group Head: {ghName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {isFinalized ? (
                        <span className="status-badge-finalized" style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                          <IconLock size={11} />
                          <span>Finalized</span>
                        </span>
                      ) : (
                        <span className="status-badge-open" style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                          <IconCircleCheck size={11} />
                          <span>Open</span>
                        </span>
                      )}
                      <IconChevronRight size={16} style={{ color: '#2563eb' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Department Selection Modal to Download */}
      {downloadSelectModal && (
        <div
          className="modal-backdrop"
          onClick={() => setDownloadSelectModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10005,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 20px 32px -4px rgba(0,0,0,0.18)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              animation: 'profilePopIn 0.16s ease-out',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconDownload size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '800', color: '#0f172a' }}>
                    Select Department to Download
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    {downloadSelectModal.rangeLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDownloadSelectModal(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '4px',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Modal Body: List of Department Download Options */}
            <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
              {downloadSelectModal.periods.map((period) => {
                const pCenter = (period.center || (isEditor ? selectedCenter : user?.center) || '').trim().toUpperCase();
                const pDept = (period.group_name || '').trim().toUpperCase();
                const ghUser = (pCenter && pCenter !== 'ALL')
                  ? (ghMapByGroup[`${pCenter}_${pDept}`] || ghMapByGroup[pDept])
                  : ghMapByGroup[pDept];
                const userGrp = (user?.group || user?.group_name || '').trim().toUpperCase();
                const ghName = ghUser?.name?.trim() || (isGhUser && userGrp === pDept ? user.name?.trim() : '');

                return (
                  <div
                    key={period.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <IconBuilding size={16} />
                      </div>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '0.9rem', fontWeight: '700', color: '#0f172a' }}>
                          {period.group_name || 'General'}
                        </h4>
                        {ghName && (
                          <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                            Group Head: {ghName}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        setDownloadSelectModal(null);
                        handleOpenDownloadModal(e, period);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 14px',
                        borderRadius: '8px',
                        border: '1px solid #bfdbfe',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        fontSize: '0.8rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        flexShrink: 0,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = '#2563eb';
                        e.currentTarget.style.color = '#ffffff';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = '#eff6ff';
                        e.currentTarget.style.color = '#1d4ed8';
                      }}
                    >
                      <IconDownload size={14} />
                      <span>Download</span>
                    </button>
                  </div>
                );
              })}

              {/* Combined Center Download Option */}
              {(isEditor || isChUser) && downloadSelectModal.periods.length > 1 && (
                <div
                  style={{
                    marginTop: '6px',
                    paddingTop: '12px',
                    borderTop: '1px dashed #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.84rem', color: '#0f172a' }}>
                      All Departments (Combined)
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Merge all departments into a single .docx document
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const targetCenter = isEditor ? selectedCenter : user?.center;
                      const yr = downloadSelectModal.monthData.year;
                      const mo = downloadSelectModal.monthData.monthIndex + 1;
                      const padMo = String(mo).padStart(2, '0');
                      const lastDay = downloadSelectModal.monthData.lastDayOfMonth;
                      const sDate = downloadSelectModal.halfNum === 1 ? `${yr}-${padMo}-01` : `${yr}-${padMo}-16`;
                      const eDate = downloadSelectModal.halfNum === 1 ? `${yr}-${padMo}-15` : `${yr}-${padMo}-${String(lastDay).padStart(2, '0')}`;
                      setDownloadSelectModal(null);
                      executeDownloadCombinedDocx({
                        center: targetCenter,
                        group_name: 'all',
                        start_date: sDate,
                        end_date: eDate,
                      });
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 14px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                      color: '#ffffff',
                      fontSize: '0.8rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(37, 99, 235, 0.2)',
                      flexShrink: 0,
                    }}
                  >
                    <IconDownload size={14} strokeWidth={2.2} />
                    <span>Download Combined</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Finalize Confirmation Modal (Group Head Role) */}
      {finalizeModalPeriod && (
        <div
          className="modal-backdrop"
          onClick={() => !submittingFinalize && setFinalizeModalPeriod(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10005,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '440px',
              width: '100%',
              boxShadow:
                '0 24px 38px -6px rgba(0, 0, 0, 0.18), 0 10px 14px -6px rgba(0, 0, 0, 0.08)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              animation: 'profilePopIn 0.18s ease-out',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '18px 22px',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    backgroundColor: '#ecfdf5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <IconCheck size={20} strokeWidth={2.5} />
                </div>
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: '1.05rem',
                      color: '#0f172a',
                      fontWeight: '700',
                    }}
                  >
                    Finalize Newsletter
                  </h3>
                  <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    Group Head Approval
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !submittingFinalize && setFinalizeModalPeriod(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '6px',
                  borderRadius: '8px',
                  display: 'flex',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px 22px' }}>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  marginBottom: '14px',
                  textAlign: 'center',
                }}
              >
                <h4 style={{ margin: 0, color: '#0f172a', fontSize: '0.96rem', fontWeight: '700' }}>
                  {finalizeModalPeriod.title}
                </h4>
              </div>

              <p
                style={{
                  margin: 0,
                  fontSize: '0.86rem',
                  color: '#475569',
                  textAlign: 'center',
                  fontWeight: '500',
                  lineHeight: '1.4',
                }}
              >
                <strong>Note:</strong> Once finalized, entries will be closed for editing and cannot be modified.
              </p>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '14px 22px',
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '10px',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setFinalizeModalPeriod(null)}
                disabled={submittingFinalize}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmFinalize}
                disabled={submittingFinalize}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#059669',
                  border: 'none',
                  color: '#ffffff',
                  cursor: submittingFinalize ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(5, 150, 105, 0.3)',
                  opacity: submittingFinalize ? 0.75 : 1,
                }}
              >
                {submittingFinalize ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" />
                    <span>Finalizing...</span>
                  </>
                ) : (
                  <>
                    <IconCheck size={16} strokeWidth={2.5} />
                    <span>Confirm Finalize</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Re-open / Unlock Period Modal (for GH / Admin) */}
      {reopenModalPeriod && (
        <div
          className="modal-backdrop"
          onClick={() => !submittingReopen && setReopenModalPeriod(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10005,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '440px',
              width: '100%',
              boxShadow:
                '0 24px 38px -6px rgba(0, 0, 0, 0.18), 0 10px 14px -6px rgba(0, 0, 0, 0.08)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              animation: 'profilePopIn 0.18s ease-out',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '18px 22px',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                color: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(245, 158, 11, 0.18)',
                    color: '#fbbf24',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                  }}
                >
                  <IconLockOpen size={19} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#f8fafc', fontWeight: '700' }}>
                    Re-open Newsletter
                  </h3>
                  <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    Unlock edition for submissions & editing
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !submittingReopen && setReopenModalPeriod(null)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  cursor: 'pointer',
                  color: '#cbd5e1',
                  padding: '6px',
                  borderRadius: '8px',
                  display: 'flex',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '22px' }}>
              <p
                style={{
                  margin: '0 0 14px 0',
                  color: '#334155',
                  fontSize: '0.92rem',
                  lineHeight: '1.5',
                }}
              >
                Are you sure you want to re-open{' '}
                <strong style={{ color: '#0f172a' }}>{reopenModalPeriod.title}</strong>?
              </p>
              <p
                style={{
                  margin: 0,
                  color: '#b45309',
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  lineHeight: '1.4',
                }}
              >
                🔓 Re-opening will unlock the period, allowing team members to add and edit entries again.
              </p>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '14px 22px',
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '10px',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setReopenModalPeriod(null)}
                disabled={submittingReopen}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmReopen}
                disabled={submittingReopen}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#d97706',
                  border: 'none',
                  color: '#ffffff',
                  cursor: submittingReopen ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(217, 119, 6, 0.3)',
                  opacity: submittingReopen ? 0.75 : 1,
                }}
              >
                {submittingReopen ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" />
                    <span>Re-opening...</span>
                  </>
                ) : (
                  <>
                    <IconLockOpen size={16} />
                    <span>Confirm Re-open</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}





      {/* Published Newsletters Modal (Clean Table matching CMTI design) */}
      {showPublishedNewslettersModal && (() => {
        const totalPublishedIssues = calendarMonthsData.reduce(
          (acc, m) => acc + (m.h1.upload ? 1 : 0) + (m.h2.upload ? 1 : 0),
          0
        );

        return (
          <div
            className="modal-backdrop"
            onClick={() => setShowPublishedNewslettersModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: '16px',
            }}
          >
            <div
              className="published-newsletters-modal"
              onClick={(e) => e.stopPropagation()}
              style={{
                borderRadius: '16px',
                width: '100%',
                maxWidth: '700px',
                maxHeight: '92vh',
                boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.25)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
            >
              {/* Header */}
              <div
                className="published-newsletters-header"
                style={{
                  padding: '14px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      backgroundColor: '#eff6ff',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconFileText size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.01em' }}>
                      Published Issues
                    </h3>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                      Official CMTI newsletter editions
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {/* Year selector pills + More Dropdown */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px',
                      backgroundColor: '#ffffff',
                      padding: '3px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                    }}
                  >
                    {topThreeYears.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setCalendarSelectedYear(String(yr))}
                        style={{
                          padding: '3px 10px',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.78rem',
                          fontWeight: String(calendarSelectedYear) === String(yr) ? '700' : '500',
                          backgroundColor: String(calendarSelectedYear) === String(yr) ? '#2563eb' : 'transparent',
                          color: String(calendarSelectedYear) === String(yr) ? '#ffffff' : '#64748b',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {yr}
                      </button>
                    ))}

                    <select
                      value={moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? String(calendarSelectedYear) : ''}
                      onChange={(e) => {
                        if (e.target.value) setCalendarSelectedYear(String(e.target.value));
                      }}
                      style={{
                        padding: '3px 6px',
                        borderRadius: '6px',
                        border: 'none',
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        outline: 'none',
                        backgroundColor: moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? '#eff6ff' : 'transparent',
                        color: moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? '#2563eb' : '#64748b',
                      }}
                    >
                      <option value="" disabled style={{ color: '#94a3b8', backgroundColor: '#ffffff' }}>
                        {moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? `${calendarSelectedYear}` : 'More...'}
                      </option>
                      {moreYearsList.map((yr) => (
                        <option key={yr} value={yr} style={{ color: '#1e293b', backgroundColor: '#ffffff' }}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPublishedNewslettersModal(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94a3b8',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Close"
                  >
                    <IconX size={20} />
                  </button>
                </div>
              </div>

              {/* Table Header */}
              <div
                className="published-newsletters-subheader"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '130px 1fr 1fr',
                  padding: '10px 22px',
                }}
              >
                <div style={{ fontSize: '0.74rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  MONTH
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <strong style={{ color: 'var(--text-heading, #475569)', fontWeight: '800' }}>ISSUE 1</strong>{' '}
                  <span style={{ fontSize: '0.72rem', textTransform: 'none', fontWeight: '500', color: '#94a3b8' }}>1st – 15th</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <strong style={{ color: 'var(--text-heading, #475569)', fontWeight: '800' }}>ISSUE 2</strong>{' '}
                  <span style={{ fontSize: '0.72rem', textTransform: 'none', fontWeight: '500', color: '#94a3b8' }}>16th – end</span>
                </div>
              </div>

              {/* Table Body (12 Month Rows) */}
              <div
                className="published-newsletters-body"
                style={{ padding: '0 22px', overflowY: 'auto', flex: 1, maxHeight: '68vh' }}
              >
                {calendarMonthsData.map((m) => {
                  const hasUpload = m.h1.upload || m.h2.upload;

                  return (
                    <div
                      key={m.index}
                      className="published-newsletters-row"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '130px 1fr 1fr',
                        alignItems: 'center',
                        padding: '8px 0',
                      }}
                    >
                      {/* Month Column */}
                      <div
                        style={{
                          fontSize: '0.9rem',
                          fontWeight: hasUpload ? '700' : '600',
                          color: hasUpload ? '#0f172a' : '#94a3b8',
                        }}
                      >
                        {m.fullName}
                      </div>

                      {/* Issue 1 Column */}
                      <div>
                        {m.h1.upload ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setPublishedPdfModal({
                                  ...m.h1.upload,
                                  rangeLabel: `${m.fullName} 01 – 15, ${calendarSelectedYear}`,
                                });
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 12px',
                                borderRadius: '6px',
                                backgroundColor: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
                                fontSize: '0.78rem',
                                fontWeight: '600',
                                cursor: 'pointer',
                              }}
                            >
                              <IconEye size={13} />
                              <span>View</span>
                            </button>
                            <a
                              href={m.h1.upload.file_url}
                              download={m.h1.upload.file_name || `${m.fullName}_Issue1.pdf`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '26px',
                                height: '26px',
                                borderRadius: '6px',
                                backgroundColor: '#ffffff',
                                color: '#475569',
                                border: '1px solid #cbd5e1',
                                textDecoration: 'none',
                              }}
                              title="Download PDF"
                            >
                              <IconDownload size={13} />
                            </a>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: '500' }}>
                            Not published
                          </span>
                        )}
                      </div>

                      {/* Issue 2 Column */}
                      <div>
                        {m.h2.upload ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setPublishedPdfModal({
                                  ...m.h2.upload,
                                  rangeLabel: `${m.fullName} 16 – ${m.lastDay}, ${calendarSelectedYear}`,
                                });
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 12px',
                                borderRadius: '6px',
                                backgroundColor: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
                                fontSize: '0.78rem',
                                fontWeight: '600',
                                cursor: 'pointer',
                              }}
                            >
                              <IconEye size={13} />
                              <span>View</span>
                            </button>
                            <a
                              href={m.h2.upload.file_url}
                              download={m.h2.upload.file_name || `${m.fullName}_Issue2.pdf`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '26px',
                                height: '26px',
                                borderRadius: '6px',
                                backgroundColor: '#ffffff',
                                color: '#475569',
                                border: '1px solid #cbd5e1',
                                textDecoration: 'none',
                              }}
                              title="Download PDF"
                            >
                              <IconDownload size={13} />
                            </a>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: '500' }}>
                            Not published
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div
                className="published-newsletters-footer"
                style={{
                  padding: '12px 22px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: '500' }}>
                  {totalPublishedIssues} of 24 issues published in {calendarSelectedYear}
                </span>
                <button
                  type="button"
                  className="published-newsletters-close-btn"
                  onClick={() => setShowPublishedNewslettersModal(false)}
                  style={{
                    padding: '6px 20px',
                    borderRadius: '8px',
                    fontSize: '0.84rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4.5. Master-Detail 12-Month Publication Calendar / Timetable Modal (Editor Only) */}
      {showPublicationCalendarModal && (() => {
        const currentSelectedMonth = calendarMonthsData[selectedCalendarMonthIndex] || calendarMonthsData[0];
        const totalYearUploads = calendarMonthsData.reduce((acc, m) => acc + m.publishedCount, 0);

        return (
          <div
            className="modal-backdrop"
            onClick={() => setShowPublicationCalendarModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9990,
              padding: '16px',
            }}
          >
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '16px',
                maxWidth: '1200px',
                width: '100%',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
                overflow: 'hidden',
                border: '1px solid #e2e8f0',
                animation: 'profilePopIn 0.2s ease-out',
              }}
            >
              {/* Modal Header */}
              <div
                style={{
                  padding: '16px 24px',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#ffffff',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                {/* Title & Badge */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      backgroundColor: '#eff6ff',
                      border: '1px solid #dbeafe',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <IconCalendarEvent size={22} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a', fontWeight: '800', letterSpacing: '-0.01em' }}>
                      Upload Official Newsletter PDF
                    </h3>
                    <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {isEditor ? 'Select a month and upload the official published newsletter PDF.' : 'Browse and view published official newsletter editions.'}
                    </span>
                  </div>
                </div>

                {/* Year Switcher inside Modal + Close Button */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#f1f5f9',
                      padding: '3px 6px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: '700', padding: '0 4px' }}>Year:</span>
                    {topThreeYears.map((yr) => {
                      const isSelected = String(yr) === String(calendarSelectedYear);
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => setCalendarSelectedYear(String(yr))}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '7px',
                            border: 'none',
                            fontSize: '0.8rem',
                            fontWeight: isSelected ? '700' : '600',
                            cursor: 'pointer',
                            backgroundColor: isSelected ? '#ffffff' : 'transparent',
                            color: isSelected ? '#2563eb' : '#64748b',
                            boxShadow: isSelected ? '0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {yr}
                        </button>
                      );
                    })}
                    <select
                      value={moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? calendarSelectedYear : ''}
                      onChange={(e) => e.target.value && setCalendarSelectedYear(e.target.value)}
                      style={{
                        background: moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? '#ffffff' : 'transparent',
                        color: moreYearsList.includes(parseInt(calendarSelectedYear, 10)) ? '#2563eb' : '#64748b',
                        border: '1px solid transparent',
                        padding: '3px 6px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        outline: 'none',
                      }}
                    >
                      <option value="" disabled style={{ color: '#94a3b8', background: '#ffffff' }}>
                        More...
                      </option>
                      {moreYearsList.map((yr) => (
                        <option key={yr} value={yr} style={{ color: '#1e293b', background: '#ffffff' }}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPublicationCalendarModal(false)}
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      cursor: 'pointer',
                      color: '#64748b',
                      padding: '6px',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#f1f5f9';
                      e.currentTarget.style.color = '#0f172a';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#f8fafc';
                      e.currentTarget.style.color = '#64748b';
                    }}
                    title="Close Calendar"
                  >
                    <IconX size={18} />
                  </button>
                </div>
              </div>

              {/* Master-Detail Split Body */}
              <div className="calendar-split-container">
                {/* Left Column: Month List (3 Columns x 4 Rows) */}
                <div className="calendar-split-left">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <h4 style={{ fontSize: '0.96rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                      Month List
                    </h4>
                    <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: '600', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', padding: '2px 8px', borderRadius: '9999px' }}>
                      12 Months
                    </span>
                  </div>

                  <div className="calendar-month-grid-3col">
                    {calendarMonthsData.map((m) => {
                      const isSelected = selectedCalendarMonthIndex === m.index;
                      const blockClass = getMonthBlockClass(m.index);
                      const hasBoth = m.h1.upload && m.h2.upload;
                      const hasAny = m.h1.upload || m.h2.upload;

                      return (
                        <div
                          key={m.index}
                          className={`calendar-month-tile ${blockClass} ${isSelected ? 'active' : ''}`}
                          onClick={() => setSelectedCalendarMonthIndex(m.index)}
                        >
                          {/* Month Header */}
                          <div className="calendar-month-tile-header">
                            <span className="calendar-month-tile-name">
                              <IconCalendarEvent size={15} style={{ color: isSelected ? '#2563eb' : '#64748b' }} />
                              <span>{m.name}</span>
                            </span>

                            {hasBoth ? (
                              <span
                                style={{
                                  width: '16px',
                                  height: '16px',
                                  borderRadius: '50%',
                                  backgroundColor: '#ecfdf5',
                                  border: '1px solid #a7f3d0',
                                  color: '#059669',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                title="Both Issue 1 and Issue 2 uploaded"
                              >
                                <IconCheck size={11} strokeWidth={3} />
                              </span>
                            ) : hasAny ? (
                              <span
                                style={{
                                  width: '7px',
                                  height: '7px',
                                  borderRadius: '50%',
                                  backgroundColor: '#10b981',
                                }}
                                title="1 of 2 uploaded"
                              />
                            ) : null}
                          </div>

                          {/* 2 Sub-lines for Issue 1 and Issue 2 */}
                          <div className="calendar-month-tile-body">
                            {/* Issue 1 line */}
                            <div className="calendar-status-line">
                              <span className={`calendar-status-dot ${m.h1.upload ? 'green' : 'gray'}`} />
                              <span style={{ color: m.h1.upload ? '#059669' : '#94a3b8', fontWeight: m.h1.upload ? '700' : '500' }}>
                                {m.h1.upload ? '✓ Issue 1' : 'Issue 1 · Empty'}
                              </span>
                            </div>

                            {/* Issue 2 line */}
                            <div className="calendar-status-line">
                              <span className={`calendar-status-dot ${m.h2.upload ? 'green' : 'gray'}`} />
                              <span style={{ color: m.h2.upload ? '#059669' : '#94a3b8', fontWeight: m.h2.upload ? '700' : '500' }}>
                                {m.h2.upload ? '✓ Issue 2' : 'Issue 2 · Empty'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Detail View for Selected Month */}
                <div className="calendar-split-right">
                  <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Detail View
                  </div>
                  <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: '#0f172a', margin: '2px 0 18px 0' }}>
                    {currentSelectedMonth.fullName} {currentSelectedMonth.year}
                  </h2>

                  {/* H1 Section (01 – 15) */}
                  <div className="calendar-detail-section">
                    <input
                      id="h1-direct-file-input"
                      type="file"
                      accept=".pdf,application/pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          handleDirectPdfUpload(
                            e.target.files[0],
                            currentSelectedMonth.h1.startDate,
                            currentSelectedMonth.h1.endDate,
                            currentSelectedMonth.h1.label,
                            currentSelectedMonth.h1.upload
                          );
                          e.target.value = '';
                        }
                      }}
                    />

                    <div className="calendar-detail-section-header">
                      <div className="calendar-detail-section-title">
                        <span className="calendar-slot-badge">Issue 1</span>
                        <span className="calendar-slot-date-label">
                          {currentSelectedMonth.name} 01 – 15, {currentSelectedMonth.year}
                        </span>
                      </div>

                      {uploadingSlotKey === `${currentSelectedMonth.h1.startDate}_${currentSelectedMonth.h1.endDate}` ? (
                        <span
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            color: '#2563eb',
                            backgroundColor: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <IconLoader2 size={13} className="animate-spin" /> Uploading...
                        </span>
                      ) : currentSelectedMonth.h1.upload ? (
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: '700',
                            color: '#059669',
                            backgroundColor: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                          title="Published PDF Present"
                        >
                          <IconCheck size={12} strokeWidth={3} /> Published
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: '600',
                            color: '#64748b',
                            backgroundColor: '#f1f5f9',
                            border: '1px solid #e2e8f0',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                          }}
                        >
                          Not Uploaded
                        </span>
                      )}
                    </div>

                    {uploadingSlotKey === `${currentSelectedMonth.h1.startDate}_${currentSelectedMonth.h1.endDate}` ? (
                      <div
                        className="calendar-doc-card"
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '12px',
                          padding: '24px',
                          backgroundColor: '#eff6ff',
                          border: '1.5px dashed #3b82f6',
                        }}
                      >
                        <IconLoader2 size={22} className="animate-spin" style={{ color: '#2563eb' }} />
                        <span style={{ fontWeight: '700', fontSize: '0.9rem', color: '#1d4ed8' }}>
                          Uploading &amp; Publishing Newsletter PDF...
                        </span>
                      </div>
                    ) : currentSelectedMonth.h1.upload ? (
                      <div className="calendar-doc-card">
                        <div className="calendar-doc-row">
                          <div className="calendar-doc-icon-box">
                            <IconFileText size={22} strokeWidth={1.8} />
                            <span style={{ fontSize: '0.58rem', fontWeight: '800', color: '#dc2626', marginTop: '1px' }}>PDF</span>
                          </div>
                          <div className="calendar-doc-info">
                            <div className="calendar-doc-title">
                              {currentSelectedMonth.h1.upload.title || currentSelectedMonth.h1.upload.file_name}
                            </div>
                            <div className="calendar-doc-meta">
                              <span>Issue 1 • {currentSelectedMonth.name} 01–15</span>
                            </div>
                          </div>
                        </div>

                        <div className="calendar-doc-actions">
                          <button
                            type="button"
                            onClick={() => window.open(currentSelectedMonth.h1.upload.file_url, '_blank', 'noopener,noreferrer')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              border: '1px solid #bfdbfe',
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              fontSize: '0.8rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                            }}
                          >
                            <IconFileText size={14} />
                            <span>View PDF</span>
                          </button>
                          {isEditor && (
                            <>
                              <button
                                type="button"
                                onClick={() => document.getElementById('h1-direct-file-input')?.click()}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#ffffff',
                                  color: '#334155',
                                  fontSize: '0.8rem',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                }}
                              >
                                <IconUpload size={14} />
                                <span>Replace</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletePdfModal({
                                  isOpen: true,
                                  uploadId: currentSelectedMonth.h1.upload.id,
                                  title: currentSelectedMonth.h1.upload.title || currentSelectedMonth.h1.upload.file_name,
                                  isDeleting: false,
                                })}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  border: '1px solid #fecdd3',
                                  backgroundColor: '#fff1f2',
                                  color: '#e11d48',
                                  fontSize: '0.8rem',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                }}
                              >
                                <IconTrash size={14} />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : isEditor ? (
                      <div
                        className={`calendar-dropzone-box ${dragOverSlotKey === `${currentSelectedMonth.h1.startDate}_${currentSelectedMonth.h1.endDate}` ? 'dragover' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverSlotKey(`${currentSelectedMonth.h1.startDate}_${currentSelectedMonth.h1.endDate}`);
                        }}
                        onDragLeave={() => setDragOverSlotKey(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverSlotKey(null);
                          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                            handleDirectPdfUpload(
                              e.dataTransfer.files[0],
                              currentSelectedMonth.h1.startDate,
                              currentSelectedMonth.h1.endDate,
                              currentSelectedMonth.h1.label,
                              null
                            );
                          }
                        }}
                        onClick={() => document.getElementById('h1-direct-file-input')?.click()}
                      >
                        <div
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            backgroundColor: '#eff6ff',
                            color: '#2563eb',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <IconUpload size={18} strokeWidth={2.2} />
                        </div>
                        <span style={{ fontSize: '0.88rem', fontWeight: '700', color: '#1e293b' }}>
                          Upload PDF
                        </span>
                        <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                          Click to choose or drag a PDF file
                        </span>
                      </div>
                    ) : (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                        No official newsletter PDF published for this period yet.
                      </div>
                    )}
                  </div>

                  {/* H2 Section (16 – End) */}
                  <div className="calendar-detail-section">
                    <input
                      id="h2-direct-file-input"
                      type="file"
                      accept=".pdf,application/pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          handleDirectPdfUpload(
                            e.target.files[0],
                            currentSelectedMonth.h2.startDate,
                            currentSelectedMonth.h2.endDate,
                            currentSelectedMonth.h2.label,
                            currentSelectedMonth.h2.upload
                          );
                          e.target.value = '';
                        }
                      }}
                    />

                    <div className="calendar-detail-section-header">
                      <div className="calendar-detail-section-title">
                        <span className="calendar-slot-badge">Issue 2</span>
                        <span className="calendar-slot-date-label">
                          {currentSelectedMonth.name} 16 – {currentSelectedMonth.lastDay}, {currentSelectedMonth.year}
                        </span>
                      </div>

                      {uploadingSlotKey === `${currentSelectedMonth.h2.startDate}_${currentSelectedMonth.h2.endDate}` ? (
                        <span
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            color: '#2563eb',
                            backgroundColor: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <IconLoader2 size={13} className="animate-spin" /> Uploading...
                        </span>
                      ) : currentSelectedMonth.h2.upload ? (
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: '700',
                            color: '#059669',
                            backgroundColor: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                          title="Published PDF Present"
                        >
                          <IconCheck size={12} strokeWidth={3} /> Published
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: '600',
                            color: '#64748b',
                            backgroundColor: '#f1f5f9',
                            border: '1px solid #e2e8f0',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                          }}
                        >
                          Not Uploaded
                        </span>
                      )}
                    </div>

                    {uploadingSlotKey === `${currentSelectedMonth.h2.startDate}_${currentSelectedMonth.h2.endDate}` ? (
                      <div
                        className="calendar-doc-card"
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '12px',
                          padding: '24px',
                          backgroundColor: '#eff6ff',
                          border: '1.5px dashed #3b82f6',
                        }}
                      >
                        <IconLoader2 size={22} className="animate-spin" style={{ color: '#2563eb' }} />
                        <span style={{ fontWeight: '700', fontSize: '0.9rem', color: '#1d4ed8' }}>
                          Uploading &amp; Publishing Newsletter PDF...
                        </span>
                      </div>
                    ) : currentSelectedMonth.h2.upload ? (
                      <div className="calendar-doc-card">
                        <div className="calendar-doc-row">
                          <div className="calendar-doc-icon-box">
                            <IconFileText size={22} strokeWidth={1.8} />
                            <span style={{ fontSize: '0.58rem', fontWeight: '800', color: '#dc2626', marginTop: '1px' }}>PDF</span>
                          </div>
                          <div className="calendar-doc-info">
                            <div className="calendar-doc-title">
                              {currentSelectedMonth.h2.upload.title || currentSelectedMonth.h2.upload.file_name}
                            </div>
                            <div className="calendar-doc-meta">
                              <span>Issue 2 • {currentSelectedMonth.name} 16–{currentSelectedMonth.lastDay}</span>
                            </div>
                          </div>
                        </div>

                        <div className="calendar-doc-actions">
                          <button
                            type="button"
                            onClick={() => window.open(currentSelectedMonth.h2.upload.file_url, '_blank', 'noopener,noreferrer')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              border: '1px solid #bfdbfe',
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              fontSize: '0.8rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                            }}
                          >
                            <IconFileText size={14} />
                            <span>View PDF</span>
                          </button>
                          {isEditor && (
                            <>
                              <button
                                type="button"
                                onClick={() => document.getElementById('h2-direct-file-input')?.click()}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#ffffff',
                                  color: '#334155',
                                  fontSize: '0.8rem',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                }}
                              >
                                <IconUpload size={14} />
                                <span>Replace</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletePdfModal({
                                  isOpen: true,
                                  uploadId: currentSelectedMonth.h2.upload.id,
                                  title: currentSelectedMonth.h2.upload.title || currentSelectedMonth.h2.upload.file_name,
                                  isDeleting: false,
                                })}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  border: '1px solid #fecdd3',
                                  backgroundColor: '#fff1f2',
                                  color: '#e11d48',
                                  fontSize: '0.8rem',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                }}
                              >
                                <IconTrash size={14} />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : isEditor ? (
                      <div
                        className={`calendar-dropzone-box ${dragOverSlotKey === `${currentSelectedMonth.h2.startDate}_${currentSelectedMonth.h2.endDate}` ? 'dragover' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverSlotKey(`${currentSelectedMonth.h2.startDate}_${currentSelectedMonth.h2.endDate}`);
                        }}
                        onDragLeave={() => setDragOverSlotKey(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverSlotKey(null);
                          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                            handleDirectPdfUpload(
                              e.dataTransfer.files[0],
                              currentSelectedMonth.h2.startDate,
                              currentSelectedMonth.h2.endDate,
                              currentSelectedMonth.h2.label,
                              null
                            );
                          }
                        }}
                        onClick={() => document.getElementById('h2-direct-file-input')?.click()}
                      >
                        <div
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            backgroundColor: '#eff6ff',
                            color: '#2563eb',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <IconUpload size={18} strokeWidth={2.2} />
                        </div>
                        <span style={{ fontSize: '0.88rem', fontWeight: '700', color: '#1e293b' }}>
                          Upload PDF
                        </span>
                        <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                          Click to choose or drag a PDF file
                        </span>
                      </div>
                    ) : (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                        No official newsletter PDF published for this period yet.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div
                style={{
                  padding: '12px 24px',
                  borderTop: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: '#64748b' }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: totalYearUploads > 0 ? '#10b981' : '#cbd5e1',
                    }}
                  />
                  <span>
                    Year <strong>{calendarSelectedYear}</strong>: <strong>{totalYearUploads} of 24</strong> issues published
                  </span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 6. Delete Published PDF Confirmation Modal */}
      {deletePdfModal.isOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !deletePdfModal.isDeleting && setDeletePdfModal({ isOpen: false, uploadId: null, title: '', isDeleting: false })}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10005,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 24px 38px -6px rgba(0, 0, 0, 0.18)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              animation: 'profilePopIn 0.18s ease-out',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 50%, #2563eb 100%)',
                color: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconTrash size={18} />
                </div>
                <h3 style={{ margin: 0, fontSize: '1rem', color: '#ffffff', fontWeight: '700' }}>
                  Delete Published PDF
                </h3>
              </div>

              <button
                type="button"
                onClick={() => !deletePdfModal.isDeleting && setDeletePdfModal({ isOpen: false, uploadId: null, title: '', isDeleting: false })}
                style={{
                  background: 'rgba(255, 255, 255, 0.18)',
                  border: '1px solid rgba(255, 255, 255, 0.28)',
                  cursor: 'pointer',
                  color: '#ffffff',
                  padding: '5px',
                  borderRadius: '6px',
                  display: 'flex',
                }}
              >
                <IconX size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px 22px' }}>
              <p style={{ margin: 0, color: '#334155', fontSize: '0.92rem', lineHeight: '1.5' }}>
                Are you sure you want to delete <strong style={{ color: '#0f172a', wordBreak: 'break-all' }}>{deletePdfModal.title}</strong>?
              </p>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 22px',
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '10px',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setDeletePdfModal({ isOpen: false, uploadId: null, title: '', isDeleting: false })}
                disabled={deletePdfModal.isDeleting}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmDeletePdf}
                disabled={deletePdfModal.isDeleting}
                style={{
                  padding: '8px 18px',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  borderRadius: '8px',
                  backgroundColor: '#2563eb',
                  border: 'none',
                  color: '#ffffff',
                  cursor: deletePdfModal.isDeleting ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                  opacity: deletePdfModal.isDeleting ? 0.75 : 1,
                }}
              >
                {deletePdfModal.isDeleting ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <IconTrash size={16} />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Period Newsletter Data Preview Modal (Option A) */}
      {showPeriodPreviewModal && (() => {
        const isSideBySide = !isEditor && compareMode && !!previewPeriodMeta?.publishedUpload;
        return (
          <div
            className="modal-backdrop"
            onClick={() => setShowPeriodPreviewModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.75)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: '10px',
            }}
          >
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: isSideBySide ? '98vw' : '100%',
                maxWidth: isSideBySide ? '1700px' : '960px',
                height: isSideBySide ? '95vh' : '92vh',
                maxHeight: isSideBySide ? '95vh' : '92vh',
                backgroundColor: '#f8fafc',
                borderRadius: '12px',
                border: '1px solid #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                padding: 0,
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                transition: 'max-width 0.2s ease',
              }}
            >
              {/* Modal Header: Clean, minimal single line */}
              <div
                style={{
                  padding: '10px 18px',
                  backgroundColor: '#ffffff',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <IconEye size={18} style={{ color: '#2563eb' }} />
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '800', color: '#0f172a' }}>
                    Preview — {previewPeriodMeta?.rangeLabel}
                  </h3>

                  {/* Compare Toggle Button or Not-Published Status (Hidden for Editor) */}
                  {!isEditor && (
                    previewPeriodMeta?.publishedUpload ? (
                      <div
                        onClick={handleToggleCompare}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '4px 12px 4px 8px',
                          borderRadius: '20px',
                          backgroundColor: compareMode ? (isDarkMode ? '#1e3a8a' : '#eff6ff') : (isDarkMode ? '#1e293b' : '#ffffff'),
                          border: compareMode ? '1.5px solid #2563eb' : (isDarkMode ? '1.5px solid #334155' : '1.5px solid #cbd5e1'),
                          cursor: 'pointer',
                          userSelect: 'none',
                          boxShadow: compareMode ? '0 2px 6px rgba(37,99,235,0.2)' : '0 1px 3px rgba(0,0,0,0.05)',
                          transition: 'all 0.2s ease',
                        }}
                        title={compareMode ? "Switch back to submissions view only" : "Compare side-by-side with official published PDF"}
                      >
                        {/* Modern iOS-style toggle track */}
                        <div
                          style={{
                            width: '32px',
                            height: '18px',
                            borderRadius: '10px',
                            backgroundColor: compareMode ? '#2563eb' : (isDarkMode ? '#475569' : '#cbd5e1'),
                            position: 'relative',
                            transition: 'background-color 0.2s ease',
                            flexShrink: 0,
                          }}
                        >
                          <div
                            style={{
                              width: '14px',
                              height: '14px',
                              borderRadius: '50%',
                              backgroundColor: '#ffffff',
                              position: 'absolute',
                              top: '2px',
                              left: compareMode ? '16px' : '2px',
                              transition: 'left 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
                            }}
                          />
                        </div>

                        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: compareMode ? (isDarkMode ? '#bfdbfe' : '#1d4ed8') : (isDarkMode ? '#cbd5e1' : '#334155'), display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span>Compare with Official PDF</span>
                          {loadingPdfMatches && <IconLoader2 size={13} className="spin" style={{ color: '#2563eb' }} />}
                        </span>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 10px',
                          borderRadius: '16px',
                          backgroundColor: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          color: '#94a3b8',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                        }}
                        title="Official newsletter PDF has not been uploaded yet for this period"
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#cbd5e1' }} />
                        <span>PDF Not Published Yet</span>
                      </div>
                    )
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setShowPeriodPreviewModal(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      padding: '6px',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Close preview"
                  >
                    <IconX size={20} />
                  </button>
                </div>
              </div>

              {/* Filter Bar: Only shown when multiple contributors or multiple centres exist */}
              {((isEditor && previewCenters.length > 1) || (!isEditor && (isChUser || isGhUser || isAdmin) && previewContributors.length > 1)) && (
                <div
                  style={{
                    padding: '6px 18px',
                    backgroundColor: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      color: '#475569',
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <IconFilter size={12} style={{ color: '#2563eb' }} />
                    <span>{isEditor ? 'Filter by Centre:' : 'Filter by Contributor:'}</span>
                  </span>

                  {isEditor ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedCenterFilter('all')}
                        style={{
                          padding: '3px 10px',
                          borderRadius: '16px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          border: selectedCenterFilter === 'all' || !selectedCenterFilter ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                          backgroundColor: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#eff6ff' : '#ffffff',
                          color: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#1d4ed8' : '#334155',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <span>All</span>
                        <span
                          style={{
                            padding: '0 5px',
                            borderRadius: '8px',
                            backgroundColor: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#bfdbfe' : '#f1f5f9',
                            color: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#1e40af' : '#64748b',
                            fontSize: '0.68rem',
                            fontWeight: '700',
                          }}
                        >
                          {previewEntries.length}
                        </span>
                      </button>
                      {previewCenters.map(({ name, count }) => {
                        const isSel = selectedCenterFilter.trim().toLowerCase() === name.trim().toLowerCase();
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setSelectedCenterFilter(name)}
                            style={{
                              padding: '3px 10px',
                              borderRadius: '16px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              border: isSel ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                              backgroundColor: isSel ? '#eff6ff' : '#ffffff',
                              color: isSel ? '#1d4ed8' : '#334155',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <span>{name}</span>
                            <span style={{ padding: '0 5px', borderRadius: '8px', backgroundColor: isSel ? '#bfdbfe' : '#f1f5f9', color: isSel ? '#1e40af' : '#64748b', fontSize: '0.68rem', fontWeight: '700' }}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedContributorId('all')}
                        style={{
                          padding: '3px 10px',
                          borderRadius: '16px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          border: selectedContributorId === 'all' || !selectedContributorId ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                          backgroundColor: selectedContributorId === 'all' || !selectedContributorId ? '#eff6ff' : '#ffffff',
                          color: selectedContributorId === 'all' || !selectedContributorId ? '#1d4ed8' : '#334155',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <span>All</span>
                        <span style={{ padding: '0 5px', borderRadius: '8px', backgroundColor: '#bfdbfe', color: '#1e40af', fontSize: '0.68rem', fontWeight: '700' }}>
                          {previewEntries.length}
                        </span>
                      </button>
                      {previewContributors.map((c) => {
                        const isSel = String(selectedContributorId) === String(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedContributorId(c.id)}
                            style={{
                              padding: '3px 10px',
                              borderRadius: '16px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              border: isSel ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                              backgroundColor: isSel ? '#eff6ff' : '#ffffff',
                              color: isSel ? '#1d4ed8' : '#334155',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <span>{c.name}</span>
                            <span style={{ padding: '0 5px', borderRadius: '8px', backgroundColor: isSel ? '#bfdbfe' : '#f1f5f9', color: isSel ? '#1e40af' : '#64748b', fontSize: '0.68rem', fontWeight: '700' }}>
                              {c.entry_count}
                            </span>
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}

              {/* Modal Body: Single paper by default, Side-by-Side when Compare toggled ON */}
              <div
                style={{
                  flex: 1,
                  overflow: isSideBySide ? 'hidden' : 'auto',
                  backgroundColor: '#cbd5e1',
                  padding: isSideBySide ? '10px' : '24px 16px',
                  display: isSideBySide ? 'grid' : 'block',
                  gridTemplateColumns: isSideBySide ? '1fr 1fr' : 'none',
                  gap: '10px',
                  height: '100%',
                }}
              >
                {/* Left Panel: Team Submissions */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    height: isSideBySide ? '100%' : 'auto',
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                    maxWidth: isSideBySide ? 'none' : '820px',
                    margin: isSideBySide ? '0' : '0 auto',
                  }}
                >
                  {/* Panel Header when comparing side-by-side */}
                  {isSideBySide && (
                    <div
                      style={{
                        padding: '8px 14px',
                        backgroundColor: '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexShrink: 0,
                      }}
                    >
                      <span style={{ fontWeight: '700', fontSize: '0.82rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <IconFileText size={15} style={{ color: '#2563eb' }} />
                        <span>Team Submissions ({previewEntries.length} entries)</span>
                      </span>
                    </div>
                  )}

                  {/* Scrollable Submissions Content */}
                  <div
                    style={{
                      flex: 1,
                      overflowY: 'auto',
                      padding: isSideBySide ? '20px 24px' : '32px 40px',
                      backgroundColor: '#ffffff',
                      fontFamily: 'Calibri, Inter, sans-serif',
                    }}
                  >
                    {loadingPreviewData ? (
                      <div style={{ textAlign: 'center', padding: '60px 24px', color: '#64748b' }}>
                        <IconLoader2 size={32} className="animate-spin text-blue-600" style={{ margin: '0 auto 12px auto' }} />
                        <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>Loading newsletter preview...</span>
                      </div>
                    ) : (
                      <>
                        {/* Document Header */}
                        <div
                          style={{
                            borderBottom: '2px solid #0f172a',
                            paddingBottom: '10px',
                            marginBottom: '20px',
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '6px',
                          }}
                        >
                          <div>
                            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#0f172a' }}>
                              CMTI Newsletter Submissions
                            </h2>
                            <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
                              Period: <strong>{previewPeriodMeta?.rangeLabel}</strong> • Year: <strong>{previewPeriodMeta?.monthData?.year || currentYearStr}</strong>
                            </div>
                          </div>
                        </div>

                        {/* Render Entries Grouped by Category */}
                        {(() => {
                          const activeEntries = isEditor
                            ? (selectedCenterFilter && selectedCenterFilter !== 'all'
                              ? previewEntries.filter(
                                (e) =>
                                  (e.center || previewContributors.find((c) => c.id === e.created_by)?.center || 'Main')
                                    .trim()
                                    .toLowerCase() === selectedCenterFilter.trim().toLowerCase()
                              )
                              : previewEntries)
                            : ((selectedContributorId && selectedContributorId !== 'all')
                              ? previewEntries.filter((e) => String(e.created_by) === String(selectedContributorId))
                              : previewEntries);

                          if (activeEntries.length === 0) {
                            return (
                              <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                                <IconFileText size={36} style={{ color: '#94a3b8', margin: '0 auto 10px auto' }} />
                                <h4 style={{ margin: 0, color: '#334155' }}>No entries found</h4>
                                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem' }}>
                                  No entries have been submitted for {previewPeriodMeta?.rangeLabel} yet.
                                </p>
                              </div>
                            );
                          }

                          // Collect distinct category IDs present in activeEntries
                          const categoryMap = new Map();
                          previewCategories.forEach((cat) => {
                            categoryMap.set(cat.id, cat);
                          });

                          // Ensure every category ID in activeEntries is represented
                          activeEntries.forEach((entry) => {
                            if (!categoryMap.has(entry.category_id)) {
                              categoryMap.set(entry.category_id, {
                                id: entry.category_id,
                                name: `Category ${entry.category_id}`,
                              });
                            }
                          });

                          let globalEntryIndex = 1;
                          return Array.from(categoryMap.values()).map((cat) => {
                            const catEntries = activeEntries.filter((e) => e.category_id === cat.id);
                            if (catEntries.length === 0) return null;

                            return (
                              <div key={cat.id} style={{ marginBottom: '28px' }}>
                                {/* Category Header Bar */}
                                <div
                                  style={{
                                    backgroundColor: '#f8fafc',
                                    borderLeft: '4px solid #2563eb',
                                    padding: '6px 12px',
                                    marginBottom: '16px',
                                    borderRadius: '0 6px 6px 0',
                                  }}
                                >
                                  <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: '700', color: '#1e293b' }}>
                                    {cat.name}
                                  </h3>
                                </div>

                                {/* Entries in Category */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                                  {catEntries.map((entry) => {
                                    const itemNumber = globalEntryIndex++;
                                    const entryCenter = (
                                      entry.center ||
                                      previewContributors.find((c) => c.id === entry.created_by)?.center ||
                                      ''
                                    ).trim();
                                    return (
                                      <div key={entry.id} style={{ paddingLeft: '8px' }}>
                                        {/* Title & Metadata Badges */}
                                        {(() => {
                                          const match = pdfMatches[entry.id];
                                          const isIncluded = match?.status === 'included';
                                          const isPossible = match?.status === 'possible';
                                          const pageNo = match?.page_no;
                                          const isMatched = isIncluded || isPossible;

                                          return (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                                                <h4
                                                  onClick={() => {
                                                    if (compareMode && pageNo) {
                                                      jumpToPdfPage(pageNo);
                                                    }
                                                  }}
                                                  style={{
                                                    margin: 0,
                                                    fontSize: '0.98rem',
                                                    fontWeight: '700',
                                                    color: compareMode && isMatched ? (isDarkMode ? '#fef08a' : '#0f172a') : (isDarkMode ? '#f8fafc' : '#0f172a'),
                                                    backgroundColor: compareMode && isIncluded
                                                      ? (isDarkMode ? 'rgba(234, 179, 8, 0.28)' : '#fef08a')
                                                      : compareMode && isPossible
                                                      ? (isDarkMode ? 'rgba(245, 158, 11, 0.22)' : '#fef3c7')
                                                      : 'transparent',
                                                    padding: compareMode && isMatched ? '2px 8px' : '0',
                                                    borderRadius: '4px',
                                                    cursor: compareMode && pageNo ? 'pointer' : 'default',
                                                    transition: 'all 0.15s ease',
                                                    border: compareMode && isIncluded
                                                      ? (isDarkMode ? '1px solid rgba(234, 179, 8, 0.5)' : '1px solid #fde047')
                                                      : 'none',
                                                  }}
                                                  title={compareMode && pageNo ? `Click to jump to Page ${pageNo} in official PDF` : undefined}
                                                >
                                                  {itemNumber}. {entry.title}
                                                </h4>

                                                {compareMode && isMatched && pageNo && (
                                                  <button
                                                    type="button"
                                                    onClick={() => jumpToPdfPage(pageNo)}
                                                    style={{
                                                      cursor: 'pointer',
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: '4px',
                                                      fontSize: '0.74rem',
                                                      color: isDarkMode ? '#93c5fd' : '#1d4ed8',
                                                      backgroundColor: isDarkMode ? 'rgba(37, 99, 235, 0.2)' : '#eff6ff',
                                                      border: isDarkMode ? '1px solid #1e40af' : '1px solid #bfdbfe',
                                                      padding: '3px 10px',
                                                      borderRadius: '999px',
                                                      fontWeight: '700',
                                                      flexShrink: 0,
                                                      transition: 'all 0.15s ease',
                                                    }}
                                                    title={`Open Page ${pageNo} in official PDF`}
                                                  >
                                                    <span>Open Pg {pageNo} ↗</span>
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })()}

                                        {/* Metadata Badges */}
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                                          {entryCenter && (
                                            <span
                                              style={{
                                                fontSize: '0.74rem',
                                                color: '#047857',
                                                backgroundColor: '#ecfdf5',
                                                border: '1px solid #a7f3d0',
                                                padding: '2px 8px',
                                                borderRadius: '6px',
                                                fontWeight: '700',
                                              }}
                                            >
                                              🏛️ {entryCenter}
                                            </span>
                                          )}
                                          {entry.group_name && (
                                            <span
                                              style={{
                                                fontSize: '0.74rem',
                                                color: '#1d4ed8',
                                                backgroundColor: '#eff6ff',
                                                border: '1px solid #bfdbfe',
                                                padding: '2px 8px',
                                                borderRadius: '6px',
                                                fontWeight: '700',
                                              }}
                                            >
                                              🏢 {entry.group_name}
                                            </span>
                                          )}
                                          <span
                                            style={{
                                              fontSize: '0.74rem',
                                              color: '#2563eb',
                                              backgroundColor: '#eff6ff',
                                              padding: '2px 8px',
                                              borderRadius: '6px',
                                              fontWeight: '600',
                                            }}
                                          >
                                            👤 {entry.created_by_name || previewContributors.find((c) => c.id === entry.created_by)?.name || 'Contributor'}
                                          </span>
                                        </div>

                                        {/* Description */}
                                        {entry.description && (
                                          <p
                                            style={{
                                              margin: '10px 0 0 0',
                                              fontSize: '0.9rem',
                                              lineHeight: '1.6',
                                              color: '#334155',
                                              whiteSpace: 'pre-wrap',
                                              fontFamily: 'inherit',
                                            }}
                                          >
                                            {entry.description}
                                          </p>
                                        )}

                                        {/* Photos Layout (Standard Centered Word Layout from Categories.jsx) */}
                                        {entry.photos && entry.photos.length > 0 && (
                                          <div
                                            style={{
                                              display: 'flex',
                                              flexDirection: 'column',
                                              alignItems: 'center',
                                              gap: '14px',
                                              marginTop: '14px',
                                            }}
                                          >
                                            {entry.photos.map((photo, pIdx) => {
                                              const photoUrl = getPhotoUrl(photo);
                                              return (
                                                <div
                                                  key={photo.id || pIdx}
                                                  style={{
                                                    width: 'fit-content',
                                                    maxWidth: '560px',
                                                    textAlign: 'center',
                                                    cursor: 'pointer',
                                                    borderRadius: '6px',
                                                    overflow: 'hidden',
                                                    border: 'none',
                                                    boxShadow: 'none',
                                                    backgroundColor: 'transparent',
                                                    padding: 0,
                                                    margin: '0 auto',
                                                    transition: 'transform 0.15s ease',
                                                  }}
                                                  onClick={() => setPreviewPhoto({ url: photoUrl, name: photo.file_name || 'Photo Preview', raw: photo })}
                                                  title="Click to view full size on big screen"
                                                >
                                                  <img
                                                    src={photoUrl}
                                                    alt="Entry Photo"
                                                    onError={(e) => handleImgError(e, photo)}
                                                    style={{
                                                      maxWidth: '100%',
                                                      maxHeight: '380px',
                                                      width: 'auto',
                                                      height: 'auto',
                                                      objectFit: 'contain',
                                                      borderRadius: '6px',
                                                      display: 'block',
                                                      margin: '0 auto',
                                                    }}
                                                  />
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </>
                    )}
                  </div>
                </div>

                {/* Right Panel: Official Published PDF (Visible only when Compare is toggled ON) */}
                {isSideBySide && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                      backgroundColor: '#ffffff',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      border: '1px solid #cbd5e1',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 14px',
                        backgroundColor: isDarkMode ? '#1e293b' : '#f8fafc',
                        borderBottom: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexShrink: 0,
                      }}
                    >
                      <span style={{ fontWeight: '700', fontSize: '0.82rem', color: isDarkMode ? '#f8fafc' : '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <IconFileText size={15} style={{ color: '#dc2626' }} />
                        <span>Official Published PDF</span>
                        {activePdfPage && (
                          <span
                            style={{
                              fontSize: '0.74rem',
                              color: '#2563eb',
                              backgroundColor: isDarkMode ? 'rgba(37,99,235,0.2)' : '#eff6ff',
                              border: isDarkMode ? '1px solid #1e40af' : '1px solid #bfdbfe',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontWeight: '700',
                              marginLeft: '6px',
                            }}
                          >
                            Viewing Page {activePdfPage}
                          </span>
                        )}
                      </span>

                      <a
                        href={previewPeriodMeta.publishedUpload.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: '0.74rem',
                          color: '#2563eb',
                          fontWeight: '600',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          textDecoration: 'none',
                        }}
                        title="Open official PDF in new tab"
                      >
                        <span>Open full screen</span>
                        <IconExternalLink size={13} />
                      </a>
                    </div>

                    <div style={{ flex: 1, backgroundColor: '#334155', height: '100%' }}>
                      <iframe
                        key={`pdf-page-${activePdfPage || 'default'}-${pdfJumpKey}`}
                        src={
                          activePdfPage
                            ? `${previewPeriodMeta.publishedUpload.file_url.split('#')[0]}#page=${activePdfPage}`
                            : previewPeriodMeta.publishedUpload.file_url
                        }
                        title="Official Published Newsletter PDF"
                        style={{
                          width: '100%',
                          height: '100%',
                          border: 'none',
                          display: 'block',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full-Screen Photo Lightbox Modal */}
      {previewPhoto && (
        <div
          className="modal-backdrop"
          onClick={() => setPreviewPhoto(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.88)',
            zIndex: 10010,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: '92vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#ffffff',
                marginBottom: '10px',
              }}
            >
              <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>
                {previewPhoto.name || 'Photo Preview'}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                style={{
                  background: 'rgba(255, 255, 255, 0.2)',
                  border: 'none',
                  color: '#ffffff',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '700',
                }}
              >
                ✕ Close
              </button>
            </div>
            <img
              src={previewPhoto.url}
              alt="Photo Full View"
              onError={(e) => handleImgError(e, previewPhoto.raw || { file_path: previewPhoto.url })}
              style={{
                maxWidth: '90vw',
                maxHeight: '82vh',
                objectFit: 'contain',
                borderRadius: '8px',
                boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
              }}
            />
          </div>
        </div>
      )}

      {/* Official Published PDF Reader Modal */}
      {publishedPdfModal && (
        <div
          className="modal-backdrop"
          onClick={() => setPublishedPdfModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.8)',
            backdropFilter: 'blur(4px)',
            zIndex: 10001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '90vw',
              maxWidth: '860px',
              height: '92vh',
              maxHeight: '94vh',
              backgroundColor: '#1e293b',
              borderRadius: '12px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              border: '1px solid #334155',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '12px 20px',
                backgroundColor: '#0f172a',
                borderBottom: '1px solid #334155',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#ffffff',
                flexShrink: 0,
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <IconFileText size={20} style={{ color: '#60a5fa' }} />
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '700', color: '#f8fafc' }}>
                    {publishedPdfModal.title || publishedPdfModal.file_name || 'Official Newsletter PDF'}
                  </h3>
                  {publishedPdfModal.rangeLabel && (
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Period: {publishedPdfModal.rangeLabel}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setPublishedPdfModal(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    padding: '6px',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Close PDF reader"
                >
                  <IconX size={20} />
                </button>
              </div>
            </div>

            {/* Embedded PDF iframe */}
            <div style={{ flex: 1, backgroundColor: '#334155', height: '100%' }}>
              <iframe
                src={publishedPdfModal.file_url}
                title="Official Published Newsletter PDF"
                style={{
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  display: 'block',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Deadline Reminder Modal Popup (Presented on First Page After Login) */}
      <DeadlineModal />
    </div>
  );
};

export default Periods;
