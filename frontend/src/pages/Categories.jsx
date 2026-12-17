import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import api, { baseURL } from '../api/api';
import { useUser } from '../context/UserContext';
import { formatErrorMessage } from '../utils/formatError';
import { validateAndCompressFiles } from '../utils/imageCompressor';
import {
  IconArrowLeft,
  IconDownload,
  IconPlus,
  IconTrash,
  IconFolder,
  IconChevronDown,
  IconChevronUp,
  IconEdit,
  IconCheck,
  IconX,
  IconCamera,
  IconUpload,
  IconClock,
  IconLock,
  IconFileText,
  IconUsersGroup,
  IconLoader2,
  IconCalendar,
  IconEye,
  IconUser,
  IconFilter,
  IconUserCheck,
  IconAlertTriangle,
  IconBuilding,
  IconSearch,
  IconInfoCircle,
  IconRotateClockwise,
} from '@tabler/icons-react';

const Categories = () => {
  const { periodId } = useParams();
  const { user } = useUser();
  const navigate = useNavigate();
  const location = useLocation();

  const passedPeriodTitle = location.state?.periodTitle;
  const passedRangeLabel = location.state?.rangeLabel;

  const currentRole = (user?.activeRole || user?.role || '').toLowerCase().trim();
  const isEditor = currentRole === 'edit' || currentRole === 'editor';
  const isAdmin = currentRole === 'admin';
  const isChUser = currentRole === 'ch';
  const isGhUser = currentRole === 'gh';

  const searchParams = new URLSearchParams(location.search);
  const isEditionSlug = typeof periodId === 'string' && /^\d{4}-\d{2}-H[12]$/i.test(periodId);

  // Maintain activeAllPeriodIds and activePrimaryPeriodId so slug and query param work interchangeably
  const [activeAllPeriodIds, setActiveAllPeriodIds] = useState(() => {
    return location.state?.allPeriodIds || searchParams.get('all_periods') || (!isEditionSlug ? periodId : '');
  });
  const [activePrimaryPeriodId, setActivePrimaryPeriodId] = useState(() => {
    return location.state?.primaryPeriodId || (!isEditionSlug && !isNaN(Number(periodId)) ? Number(periodId) : null);
  });

  const queryPeriodId = activeAllPeriodIds || activePrimaryPeriodId || periodId;
  const isCombinedMode = Boolean((activeAllPeriodIds && activeAllPeriodIds.includes(',')) || isEditor || isChUser);

  const [period, setPeriod] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadingCategoryId, setDownloadingCategoryId] = useState(null);

  const isViewOnly = isEditor || period?.edit === false;
  const canViewAll = isEditor || isChUser || isGhUser || isViewOnly;

  // Accordion state: ID of currently expanded category (only one expanded at a time)
  const [expandedCategoryId, setExpandedCategoryId] = useState(null);
  const [categoryEntries, setCategoryEntries] = useState([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entriesError, setEntriesError] = useState('');

  // Add Entry mini-form state (inside expanded category)
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newFiles, setNewFiles] = useState([]);
  const [newPhotoCaptions, setNewPhotoCaptions] = useState({});
  const [submittingNew, setSubmittingNew] = useState(false);
  const [addError, setAddError] = useState('');
  const fileInputRef = useRef(null);

  // Inline Entry Edit state
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Add Photo + Caption modal state (when clicking "+ Photo" on an existing entry)
  const [addPhotoModal, setAddPhotoModal] = useState(null);

  // Custom Category Modal state
  const [showOtherModal, setShowOtherModal] = useState(false);
  const [otherTitle, setOtherTitle] = useState('');
  const [creatingOther, setCreatingOther] = useState(false);
  const [otherError, setOtherError] = useState('');

  // Finalize Submissions modal state
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [submittingFinalize, setSubmittingFinalize] = useState(false);
  const [finalizeError, setFinalizeError] = useState('');
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [submittingReopen, setSubmittingReopen] = useState(false);

  // Preview Newsletter Modal & Filter state
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewCategory, setPreviewCategory] = useState(null);
  const [contributors, setContributors] = useState([]);
  const [loadingContributors, setLoadingContributors] = useState(false);
  const [selectedContributorId, setSelectedContributorId] = useState(null);
  const [selectedCenterFilter, setSelectedCenterFilter] = useState('all');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('all');
  const [previewEntries, setPreviewEntries] = useState([]);
  const [loadingPreviewData, setLoadingPreviewData] = useState(false);

  // Group preview entries by Centre for Editor view
  const previewCenters = useMemo(() => {
    const counts = {};
    previewEntries.forEach((e) => {
      const cName = (
        e.center ||
        contributors.find((c) => c.id === e.created_by)?.center ||
        'Main'
      ).trim();
      counts[cName] = (counts[cName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [previewEntries, contributors]);

  // Group preview entries by Department for CH view
  const previewDepartments = useMemo(() => {
    const counts = {};
    previewEntries.forEach((e) => {
      const dName = (
        e.group_name ||
        e.department ||
        contributors.find((c) => c.id === e.created_by)?.group ||
        'General'
      ).trim();
      counts[dName] = (counts[dName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [previewEntries, contributors]);

  // Main Page Period Entries & Category Filter Toolbar state
  const [allPeriodEntries, setAllPeriodEntries] = useState([]);
  const [mainPageCenterFilter, setMainPageCenterFilter] = useState('all');
  const [mainPageDeptFilter, setMainPageDeptFilter] = useState('all');
  const [categoryTab, setCategoryTab] = useState(() => (isEditor || isChUser ? 'with_entries' : 'all'));
  const [categorySearchQuery, setCategorySearchQuery] = useState('');

  // Default to showing categories with entries for Editor and CH
  useEffect(() => {
    if (isEditor || isChUser) {
      setCategoryTab('with_entries');
    }
  }, [isEditor, isChUser]);

  // Group all period entries by Centre for main page filtering
  const mainPageCenters = useMemo(() => {
    const counts = {};
    allPeriodEntries.forEach((e) => {
      const cName = (e.center || 'Main').trim();
      counts[cName] = (counts[cName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allPeriodEntries]);

  // Group all period entries by Department for CH filtering
  const mainPageDepartments = useMemo(() => {
    const counts = {};
    allPeriodEntries.forEach((e) => {
      const dName = (e.group_name || 'General').trim();
      counts[dName] = (counts[dName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allPeriodEntries]);

  // Count of entries per category on the main page (reacts to mainPageCenterFilter & mainPageDeptFilter)
  const categoryEntryCounts = useMemo(() => {
    const map = {};
    allPeriodEntries.forEach((e) => {
      if (mainPageCenterFilter && mainPageCenterFilter !== 'all') {
        const entryCenter = (e.center || '').trim().toLowerCase();
        if (entryCenter !== mainPageCenterFilter.trim().toLowerCase()) return;
      }
      if (mainPageDeptFilter && mainPageDeptFilter !== 'all') {
        const entryDept = (e.group_name || '').trim().toLowerCase();
        if (entryDept !== mainPageDeptFilter.trim().toLowerCase()) return;
      }
      map[e.category_id] = (map[e.category_id] || 0) + 1;
    });
    return map;
  }, [allPeriodEntries, mainPageCenterFilter, mainPageDeptFilter]);

  // Auto-expand first populated category for editor or CH on initial load
  const autoExpandedRef = useRef(false);
  useEffect(() => {
    if ((isEditor || isChUser) && !autoExpandedRef.current && categories.length > 0 && allPeriodEntries.length > 0) {
      const firstWithEntries = categories.find((c) => (categoryEntryCounts[c.id] || 0) > 0);
      if (firstWithEntries) {
        setExpandedCategoryId(firstWithEntries.id);
        fetchCategoryEntries(firstWithEntries.id);
        autoExpandedRef.current = true;
      }
    }
  }, [isEditor, isChUser, categories, allPeriodEntries, categoryEntryCounts]);

  // Filtered categories for display based on search
  const displayedCategories = useMemo(() => {
    return categories.filter((category) => {
      if (categorySearchQuery.trim()) {
        const q = categorySearchQuery.toLowerCase();
        const matchesName = category.name.toLowerCase().includes(q);
        const hasMatchingEntry = allPeriodEntries.some((e) => {
          if (e.category_id !== category.id) return false;
          if (mainPageCenterFilter !== 'all' && (e.center || '').trim().toLowerCase() !== mainPageCenterFilter.trim().toLowerCase()) return false;
          if (mainPageDeptFilter !== 'all' && (e.group_name || '').trim().toLowerCase() !== mainPageDeptFilter.trim().toLowerCase()) return false;
          return (
            (e.title && e.title.toLowerCase().includes(q)) ||
            (e.description && e.description.toLowerCase().includes(q)) ||
            (e.created_by_name && e.created_by_name.toLowerCase().includes(q)) ||
            (e.group_name && e.group_name.toLowerCase().includes(q)) ||
            (e.center && e.center.toLowerCase().includes(q))
          );
        });
        if (!matchesName && !hasMatchingEntry) return false;
      }
      return true;
    });
  }, [categories, categorySearchQuery, allPeriodEntries, mainPageCenterFilter, mainPageDeptFilter]);

  // Separate into categories with entries vs other categories
  const categoriesWithEntries = useMemo(() => {
    return displayedCategories.filter((c) => (categoryEntryCounts[c.id] || 0) > 0);
  }, [displayedCategories, categoryEntryCounts]);

  const categoriesToRender = useMemo(() => {
    if (categoryTab === 'with_entries') {
      return categoriesWithEntries;
    }
    return displayedCategories;
  }, [categoryTab, categoriesWithEntries, displayedCategories]);

  // Photo Lightbox modal
  const [previewPhoto, setPreviewPhoto] = useState(null);

  // React Confirmation Modal state
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Yes, Delete',
    cancelText: 'No, Cancel',
    onConfirm: null,
  });

  const openConfirmDialog = ({ title, message, confirmText = 'Yes, Delete', cancelText = 'No, Cancel', onConfirm }) => {
    setConfirmDialog({
      isOpen: true,
      title: title || 'Are you sure?',
      message: message || 'Are you sure you want to proceed?',
      confirmText,
      cancelText,
      onConfirm,
    });
  };

  const closeConfirmDialog = () => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  };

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

  // Deadline Warning Banner state
  const [deadlineWarning, setDeadlineWarning] = useState(false);

  // If periodId is an edition slug (e.g. 2026-10-H1) and IDs not yet passed in state, resolve them from backend
  useEffect(() => {
    if (!user) {
      navigate('/');
      return;
    }

    if (isEditionSlug && (!activeAllPeriodIds || !activePrimaryPeriodId)) {
      const parts = periodId.split('-');
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const isH1 = parts[2].toUpperCase() === 'H1';
        api
          .get('/periods/', { params: { year: y, month: m } })
          .then((res) => {
            const halfPeriods = (res.data || []).filter((p) => {
              if (!p.start_date) return false;
              const day = parseInt(p.start_date.split('-')[2], 10);
              return isH1 ? day <= 15 : day > 15;
            });
            if (halfPeriods.length > 0) {
              const ids = halfPeriods.map((p) => p.id).join(',');
              setActiveAllPeriodIds(ids);
              setActivePrimaryPeriodId(halfPeriods[0].id);
              setPeriod(halfPeriods[0]);
            }
          })
          .catch((err) => console.error('Failed to resolve edition periods:', err));
      }
    }
  }, [user, periodId, isEditionSlug, activeAllPeriodIds, activePrimaryPeriodId, navigate]);

  useEffect(() => {
    if (!user) return;
    const effectiveId = activePrimaryPeriodId || (!isEditionSlug && !isNaN(Number(periodId)) ? Number(periodId) : null);
    if (effectiveId) {
      fetchPeriod(effectiveId);
    }
    if (queryPeriodId) {
      fetchCategories();
      fetchAllPeriodEntries();
    }
  }, [user, periodId, queryPeriodId, activePrimaryPeriodId]);

  const fetchPeriod = async (targetId) => {
    const idToFetch = targetId || activePrimaryPeriodId || (!isEditionSlug && !isNaN(Number(periodId)) ? Number(periodId) : null);
    if (!idToFetch) return;
    try {
      const res = await api.get(`/periods/${idToFetch}`);
      setPeriod(res.data);
      if (res.data && res.data.edit === true && res.data.end_date) {
        const endDateParts = res.data.end_date.split('-');
        if (endDateParts.length === 3) {
          const endDate = new Date(endDateParts[0], endDateParts[1] - 1, endDateParts[2]);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const diffDays = Math.ceil((endDate - today) / (1000 * 60 * 60 * 24));
          if (diffDays <= 4 && diffDays >= 0) {
            setDeadlineWarning(true);
          }
        }
      }
    } catch (err) {
      console.error('Failed to fetch period details:', err);
    }
  };

  const fetchCategories = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/categories/?period_id=${queryPeriodId}`);
      setCategories(res.data);
    } catch (err) {
      console.error('Failed to fetch categories:', err);
      setError('Failed to load categories. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Fetch all entries for this period to compute counts and enable Centre-based filtering
  const fetchAllPeriodEntries = async () => {
    try {
      let url = `/entries/?period_id=${queryPeriodId}`;
      if (!canViewAll && user?.id) {
        url += `&created_by=${user.id}`;
      }
      const res = await api.get(url);
      setAllPeriodEntries(res.data || []);
    } catch (err) {
      console.error('Failed to fetch period entries:', err);
    }
  };

  // Fetch entries for a single expanded category
  const fetchCategoryEntries = async (catId) => {
    setLoadingEntries(true);
    setEntriesError('');
    try {
      let url = `/entries/?period_id=${queryPeriodId}&category_id=${catId}`;
      if (!canViewAll && user?.id) {
        url += `&created_by=${user.id}`;
      }
      const res = await api.get(url);
      setCategoryEntries(res.data);
    } catch (err) {
      console.error('Failed to fetch category entries:', err);
      setEntriesError('Failed to load entries for this category.');
    } finally {
      setLoadingEntries(false);
    }
  };

  // Accordion toggle: expands or collapses a category
  const handleToggleExpand = (catId) => {
    if (expandedCategoryId === catId) {
      setExpandedCategoryId(null);
      setCategoryEntries([]);
    } else {
      setExpandedCategoryId(catId);
      resetAddForm();
      setEditingEntryId(null);
      fetchCategoryEntries(catId);
    }
  };

  const resetAddForm = () => {
    setNewTitle('');
    setNewDescription('');
    setNewFiles([]);
    setNewPhotoCaptions({});
    setAddError('');
  };

  // Handle updating photo caption
  const handleUpdatePhotoCaption = async (photoId, catId, newCaption) => {
    try {
      await api.patch(`/photos/${photoId}`, { caption: newCaption.trim() });
      fetchCategoryEntries(catId);
    } catch (err) {
      console.error('Failed to update photo caption:', err);
    }
  };

  // Handle adding new entry inside expanded accordion
  const handleAddEntrySubmit = async (e, catId) => {
    e.preventDefault();
    setAddError('');

    if (!newTitle.trim()) {
      setAddError('Title is required.');
      return;
    }

    setSubmittingNew(true);
    try {
      const res = await api.post('/entries/', {
        period_id: Number(activePrimaryPeriodId || period?.id || periodId),
        category_id: Number(catId),
        group_name: user?.group || user?.group_name || period?.group_name || 'General',
        title: newTitle.trim(),
        description: newDescription.trim() || null,
        display_order: categoryEntries.length,
        created_by: user.id,
      });

      // Upload initial photos if selected via batch endpoint
      if (newFiles && newFiles.length > 0 && res.data && res.data.id) {
        const captionsList = newFiles.map((_, idx) => newPhotoCaptions[idx]?.trim() || '');
        try {
          const formData = new FormData();
          formData.append('entry_id', res.data.id);
          formData.append('uploaded_by', user.id);
          newFiles.forEach((file) => {
            formData.append('files', file);
          });
          formData.append('captions', JSON.stringify(captionsList));
          await api.post('/photos/batch', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
        } catch (batchErr) {
          console.warn('Batch photo upload failed, attempting single upload fallback:', batchErr);
          for (let i = 0; i < newFiles.length; i++) {
            const formData = new FormData();
            formData.append('entry_id', res.data.id);
            formData.append('uploaded_by', user.id);
            formData.append('display_order', i);
            formData.append('caption', captionsList[i] || '');
            formData.append('file', newFiles[i]);
            try {
              await api.post('/photos/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
              });
            } catch (singleErr) {
              console.error('Failed to upload photo:', singleErr);
            }
          }
        }
      }

      resetAddForm();
      fetchCategoryEntries(catId);
      fetchAllPeriodEntries();
    } catch (err) {
      console.error('Failed to create entry:', err);
      setAddError(
        formatErrorMessage(err, 'Failed to add entry. Please try again.')
      );
    } finally {
      setSubmittingNew(false);
    }
  };

  // Open caption modal before uploading photos to an existing entry
  const handleAddPhotoToEntry = async (entryId, catId, files) => {
    if (!files || files.length === 0) return;
    try {
      const processedFiles = await validateAndCompressFiles(files);
      const items = processedFiles.map((file) => ({
        file,
        previewUrl: URL.createObjectURL(file),
        caption: '',
      }));
      setAddPhotoModal({ entryId, catId, items, uploading: false });
    } catch (err) {
      alert(err.message || 'Failed to process files.');
    }
  };

  const closeAddPhotoModal = () => {
    setAddPhotoModal((prev) => {
      if (prev?.items) {
        prev.items.forEach((item) => {
          try {
            URL.revokeObjectURL(item.previewUrl);
          } catch {
            // ignore
          }
        });
      }
      return null;
    });
  };

  const handleConfirmAddPhotos = async () => {
    if (!addPhotoModal || addPhotoModal.items.length === 0) return;
    const { entryId, catId, items } = addPhotoModal;
    const captionsList = items.map((item) => (item.caption || '').trim());

    setAddPhotoModal((prev) => (prev ? { ...prev, uploading: true } : prev));

    try {
      const formData = new FormData();
      formData.append('entry_id', entryId);
      formData.append('uploaded_by', user.id);
      items.forEach((item) => {
        formData.append('files', item.file);
      });
      formData.append('captions', JSON.stringify(captionsList));
      await api.post('/photos/batch', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      fetchCategoryEntries(catId);
      fetchAllPeriodEntries();
      closeAddPhotoModal();
    } catch (err) {
      console.warn('Batch upload to existing entry failed, trying single upload:', err);
      let anyUploaded = false;
      for (let i = 0; i < items.length; i++) {
        const formData = new FormData();
        formData.append('entry_id', entryId);
        formData.append('uploaded_by', user.id);
        formData.append('display_order', i);
        formData.append('caption', captionsList[i] || '');
        formData.append('file', items[i].file);
        try {
          await api.post('/photos/', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          anyUploaded = true;
        } catch (singleErr) {
          console.error('Failed to upload single photo:', singleErr);
        }
      }
      if (anyUploaded) {
        fetchCategoryEntries(catId);
        fetchAllPeriodEntries();
        closeAddPhotoModal();
      } else {
        setAddPhotoModal((prev) => (prev ? { ...prev, uploading: false } : prev));
        alert(formatErrorMessage(err, 'Failed to upload photos.'));
      }
    }
  };

  // Handle deleting a photo from an entry
  const handleDeletePhoto = (photoId, catId, photoName) => {
    openConfirmDialog({
      title: 'Delete Photo',
      message: photoName
        ? `Are you sure you want to delete the photo "${photoName}"?`
        : 'Are you sure you want to delete this photo?',
      confirmText: 'Yes, Delete',
      cancelText: 'No, Cancel',
      onConfirm: async () => {
        try {
          await api.delete(`/photos/${photoId}?user_id=${user.id}`);
          fetchCategoryEntries(catId);
        } catch (err) {
          console.error('Failed to delete photo:', err);
          alert(formatErrorMessage(err, 'Failed to delete photo.'));
        }
      },
    });
  };

  // Start inline editing of an entry
  const handleStartEditEntry = (entry) => {
    setEditingEntryId(entry.id);
    setEditTitle(entry.title || '');
    setEditDescription(entry.description || '');
  };

  // Save inline edit of an entry
  const handleSaveEditEntry = async (entryId, catId) => {
    if (!editTitle.trim()) {
      alert('Title is required.');
      return;
    }
    setSavingEdit(true);
    try {
      await api.put(`/entries/${entryId}`, {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        updated_by: user.id,
      });
      setEditingEntryId(null);
      fetchCategoryEntries(catId);
      fetchAllPeriodEntries();
    } catch (err) {
      console.error('Failed to update entry:', err);
      alert(formatErrorMessage(err, 'Failed to update entry.'));
    } finally {
      setSavingEdit(false);
    }
  };

  // Delete an entry
  const handleDeleteEntry = (entryId, catId, entryTitle) => {
    openConfirmDialog({
      title: 'Delete Newsletter Entry',
      message: entryTitle
        ? `Are you sure you want to delete the entry "${entryTitle}"? This action cannot be undone.`
        : 'Are you sure you want to delete this entry? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'No, Cancel',
      onConfirm: async () => {
        try {
          await api.delete(`/entries/${entryId}?user_id=${user.id}`);
          fetchCategoryEntries(catId);
          fetchAllPeriodEntries();
        } catch (err) {
          console.error('Failed to delete entry:', err);
          alert(formatErrorMessage(err, 'Failed to delete entry.'));
        }
      },
    });
  };

  // Handle adding custom "Other" category
  const handleAddOtherCategory = async (e) => {
    e.preventDefault();
    setOtherError('');
    if (!otherTitle.trim()) {
      setOtherError('Category name is required.');
      return;
    }
    setCreatingOther(true);
    try {
      const maxStage = categories.reduce(
        (max, c) => (c.stage_number > max ? c.stage_number : max),
        0
      );
      const targetPeriodIds = (isChUser && activeAllPeriodIds)
        ? activeAllPeriodIds.split(',').map((id) => Number(id.trim())).filter(Boolean)
        : [Number(activePrimaryPeriodId || period?.id || periodId)];

      await Promise.all(
        targetPeriodIds.map((pId) =>
          api.post('/categories/', {
            name: otherTitle.trim(),
            stage_number: maxStage + 1,
            period_id: pId,
          })
        )
      );
      setOtherTitle('');
      setShowOtherModal(false);
      fetchCategories();
    } catch (err) {
      console.error('Failed to create custom category:', err);
      setOtherError(
        formatErrorMessage(err, 'Failed to create category. Please try again.')
      );
    } finally {
      setCreatingOther(false);
    }
  };

  // Handle deleting a custom category
  const handleDeleteCustomCategory = (e, catId, catName) => {
    e.stopPropagation();
    openConfirmDialog({
      title: 'Delete Category',
      message: catName
        ? `Are you sure you want to delete the custom category "${catName}"? All entries and photos inside it will also be deleted.`
        : 'Are you sure you want to delete this custom category? All entries and photos inside it will also be deleted.',
      confirmText: 'Yes, Delete Category',
      cancelText: 'No, Cancel',
      onConfirm: async () => {
        try {
          if (isChUser && catName) {
            const matchingCats = categories.filter(
              (c) => c.period_id && c.name.trim().toLowerCase() === catName.trim().toLowerCase()
            );
            await Promise.all(matchingCats.map((c) => api.delete(`/categories/${c.id}`)));
          } else {
            await api.delete(`/categories/${catId}`);
          }
          if (expandedCategoryId === catId) {
            setExpandedCategoryId(null);
            setCategoryEntries([]);
          }
          fetchCategories();
        } catch (err) {
          console.error('Failed to delete category:', err);
          alert('Failed to delete category.');
        }
      },
    });
  };

  // Handle downloading full newsletter docx
  const handleDownload = async () => {
    setDownloading(true);
    try {
      let url = '';
      if ((isCombinedMode || isEditor) && period?.start_date && period?.end_date) {
        const targetCenter = isEditor ? 'all' : (user?.center || period?.center || 'all');
        url = `/periods/center/generate-combined-docx?center=${encodeURIComponent(targetCenter)}&start_date=${period.start_date}&end_date=${period.end_date}`;
      } else {
        url = `/periods/${periodId}/generate-docx`;
        if (!canViewAll && user?.id) {
          url += `?created_by=${user.id}`;
        }
      }
      const response = await api.get(url, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const urlBlob = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = urlBlob;
      const rawTitle = passedPeriodTitle || period?.title || `Newsletter_Period_${periodId}`;
      const cleanTitle = rawTitle.replace(/[/\\?%*:|"<>]/g, '_').trim().replace(/\s+/g, '_');
      const filename = `${cleanTitle || 'Newsletter'}.docx`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(urlBlob);
    } catch (err) {
      console.error('Failed to download docx:', err);
      let errorMsg = 'Failed to download newsletter.';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          if (json.detail) errorMsg = json.detail;
        } catch {
          // ignore
        }
      } else if (err.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      }
      alert(errorMsg);
    } finally {
      setDownloading(false);
    }
  };

  const handleConfirmFinalize = async () => {
    const targetId = activePrimaryPeriodId || period?.id || periodId;
    if (!targetId) return;
    if (allPeriodEntries.length === 0) {
      setFinalizeError('You have not filled any data in any category for this period, so it cannot be finalized. Please add at least 1 entry first.');
      return;
    }
    setSubmittingFinalize(true);
    setFinalizeError('');
    try {
      await api.post(`/periods/${targetId}/finalize`);
      setPeriod((prev) => (prev ? { ...prev, edit: false } : prev));
      setShowFinalizeModal(false);
    } catch (err) {
      console.error('Failed to finalize period:', err);
      setFinalizeError(err.response?.data?.detail || 'Failed to finalize newsletter.');
    } finally {
      setSubmittingFinalize(false);
    }
  };

  const handleConfirmReopen = async () => {
    const targetId = activePrimaryPeriodId || period?.id || periodId;
    if (!targetId) return;
    setSubmittingReopen(true);
    try {
      await api.post(`/periods/${targetId}/reopen`);
      setPeriod((prev) => (prev ? { ...prev, edit: true } : prev));
      setShowReopenModal(false);
    } catch (err) {
      console.error('Failed to reopen period:', err);
      alert(err.response?.data?.detail || 'Failed to re-open newsletter submissions.');
    } finally {
      setSubmittingReopen(false);
    }
  };

  const handleDownloadCategoryDocx = async (e, category) => {
    e.stopPropagation();
    setDownloadingCategoryId(category.id);
    try {
      let url = '';
      if ((isCombinedMode || isEditor) && period?.start_date && period?.end_date) {
        const targetCenter = isEditor ? 'all' : (user?.center || period?.center || 'all');
        url = `/periods/center/generate-combined-docx?center=${encodeURIComponent(targetCenter)}&start_date=${period.start_date}&end_date=${period.end_date}&category_id=${category.id}`;
      } else {
        url = `/periods/${periodId}/categories/${category.id}/generate-docx`;
        if (!canViewAll && user?.id) {
          url += `?created_by=${user.id}`;
        }
      }
      const response = await api.get(url, { responseType: 'blob' });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const urlBlob = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = urlBlob;
      const cleanCatName = (category.name || 'Category').replace(/[/\\?%*:|"<>]/g, '_').trim().replace(/\s+/g, '_');
      const filename = `${cleanCatName}_entries.docx`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(urlBlob);
    } catch (err) {
      console.error('Failed to download category docx:', err);
      let errorMsg = 'Failed to download category document.';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          if (json.detail) errorMsg = json.detail;
        } catch {
          // ignore
        }
      } else if (err.response?.data?.detail) {
        errorMsg = err.response.data.detail;
      }
      alert(errorMsg);
    } finally {
      setDownloadingCategoryId(null);
    }
  };

  const handleOpenPreview = async (targetCategory = null) => {
    // Ensure targetCategory is a valid category object (and not a React click Event object)
    const validCategory =
      targetCategory && typeof targetCategory === 'object' && typeof targetCategory.id === 'number'
        ? targetCategory
        : null;

    setPreviewCategory(validCategory);
    setShowPreviewModal(true);
    setSelectedContributorId(null);
    setSelectedCenterFilter('all');
    setSelectedDeptFilter('all');
    setLoadingPreviewData(true);
    setLoadingContributors(true);
    try {
      let entriesUrl = `/entries/?period_id=${queryPeriodId}`;
      if (validCategory?.id) {
        entriesUrl += `&category_id=${validCategory.id}`;
      }
      if (!canViewAll && user?.id) {
        entriesUrl += `&created_by=${user.id}`;
      }
      const [contribRes, entriesRes] = await Promise.all([
        api.get(`/periods/${queryPeriodId}/contributors`),
        api.get(entriesUrl),
      ]);
      const allEntries = entriesRes.data || [];
      let allContribs = contribRes.data || [];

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
        } else {
          allContribs = allContribs.map((c) => ({
            ...c,
            entry_count: allEntries.length,
          }));
        }
      } else if (validCategory?.id) {
        const activeUserIds = new Set(allEntries.map((e) => e.created_by));
        allContribs = allContribs
          .filter((c) => activeUserIds.has(c.id))
          .map((c) => ({
            ...c,
            entry_count: allEntries.filter((e) => e.created_by === c.id).length,
          }));
      }

      setContributors(allContribs);
      setPreviewEntries(allEntries);

      if (!canViewAll && user?.id) {
        setSelectedContributorId(user.id);
      } else {
        setSelectedContributorId('all');
      }
    } catch (err) {
      console.error('Failed to load preview details:', err);
    } finally {
      setLoadingPreviewData(false);
      setLoadingContributors(false);
    }
  };

  const getEditorTitle = () => {
    if (passedRangeLabel) return `The Science of Making — ${passedRangeLabel}`;
    if (isEditionSlug) {
      const parts = periodId.split('-');
      if (parts.length === 3) {
        const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const mName = monthNames[parseInt(parts[1], 10)] || parts[1];
        const days = parts[2].toUpperCase() === 'H1' ? '1–15' : '16–31';
        return `The Science of Making — ${mName} ${days}, ${parts[0]}`;
      }
    }
    if (period?.start_date && period?.end_date) {
      const parts = period.start_date.split('-');
      const eParts = period.end_date.split('-');
      if (parts.length === 3 && eParts.length === 3) {
        const s = new Date(parts[0], parts[1] - 1, parts[2]);
        const e = new Date(eParts[0], eParts[1] - 1, eParts[2]);
        const sMonth = s.toLocaleString('en-US', { month: 'short' });
        const eMonth = e.toLocaleString('en-US', { month: 'short' });
        const sDay = s.getDate();
        const eDay = e.getDate();
        const year = e.getFullYear();
        if (sMonth === eMonth) {
          return `The Science of Making — ${sMonth} ${sDay}–${eDay}, ${year}`;
        }
        return `The Science of Making — ${sMonth} ${sDay} – ${eMonth} ${eDay}, ${year}`;
      }
    }
    return period?.title || 'The Science of Making Overview';
  };

  const displayPeriodTitle = (isEditor || isChUser || isEditionSlug)
    ? getEditorTitle()
    : ((isCombinedMode && passedPeriodTitle)
      ? passedPeriodTitle
      : (period?.title || passedPeriodTitle || `Newsletter Period #${periodId}`));

  return (
    <div className="categories-page">
      {/* 1. Top Breadcrumb Navigation */}
      <div>
        <button
          type="button"
          onClick={() => navigate('/periods')}
          className="btn-back-pill"
          title="Return to Newsletter Overview"
        >
          <div className="back-icon-circle">
            <IconArrowLeft size={16} strokeWidth={2.4} />
          </div>
          <span>Back</span>
        </button>
      </div>

      {/* 2. Hero Context Banner */}
      <div className="categories-hero">
        <div className="categories-hero-left">
          <h2 className="categories-hero-title">
            <IconCalendar size={24} style={{ color: '#2563eb' }} />
            <span>{displayPeriodTitle}</span>
          </h2>
          <div className="categories-hero-meta">
            {isEditor ? (
              <span
                style={{
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                  padding: '3px 10px',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <IconBuilding size={14} />
                <span>All Centres</span>
              </span>
            ) : isChUser ? (
              <span
                style={{
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                  padding: '3px 10px',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <IconBuilding size={14} />
                <span>{period?.center || user?.center || 'Center'}</span>
              </span>
            ) : (
              <>
                <span className="group-badge-hero">
                  <IconUsersGroup size={13} />
                  {isCombinedMode
                    ? `All Departments (${period?.center || user?.center || 'Center'})`
                    : (period?.group_name || user?.group || user?.group_name || 'General')}
                </span>
                <span>•</span>
                {period?.edit === false ? (
                  <span className="status-badge-finalized">
                    <IconLock size={12} />
                    <span>Finalized</span>
                  </span>
                ) : (
                  <span className="status-badge-open">
                    <IconCheck size={12} strokeWidth={2.5} />
                    <span>Open for Editing</span>
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Top Actions: Preview, Finalize & Download */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>

          {/* Preview Newsletter Button */}
          <button
            onClick={() => handleOpenPreview(null)}
            className="btn-action-preview"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 13px',
              fontSize: '0.84rem',
              fontWeight: '600',
              borderRadius: '8px',
              backgroundColor: '#2563eb',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 1px 4px rgba(37, 99, 235, 0.2)',
              transition: 'all 0.16s ease',
            }}
            title="Preview formatted newsletter layout and filter by contributor"
          >
            <IconEye size={16} />
            <span>Preview Newsletter</span>
          </button>

          {/* Finalize Submissions Button (Strictly for Group Head) */}
          {isGhUser && period?.edit !== false && (
            <button
              type="button"
              onClick={() => {
                setFinalizeError('');
                setShowFinalizeModal(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 13px',
                fontSize: '0.84rem',
                fontWeight: '600',
                borderRadius: '8px',
                backgroundColor: '#059669',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 1px 4px rgba(5, 150, 105, 0.25)',
                transition: 'all 0.16s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#047857';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#059669';
              }}
              title="Finalize newsletter submissions for this period"
            >
              <IconCheck size={16} strokeWidth={2.5} />
              <span>Finalize Submissions</span>
            </button>
          )}

          {/* Re-open Submissions Button temporarily disabled — only Finalize Submissions is shown for GH
          {(isGhUser || isEditor) && period?.edit === false && (
            <button
              type="button"
              onClick={() => setShowReopenModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 13px',
                fontSize: '0.84rem',
                fontWeight: '600',
                borderRadius: '8px',
                backgroundColor: '#d97706',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 1px 4px rgba(217, 119, 6, 0.25)',
                transition: 'all 0.16s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#b45309';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#d97706';
              }}
              title="Re-open newsletter submissions to allow further editing"
            >
              <IconRotateClockwise size={16} />
              <span>Re-open Submissions</span>
            </button>
          )}
          */}

          {/* Download Full Newsletter */}
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 13px',
              fontSize: '0.84rem',
              fontWeight: '600',
              borderRadius: '8px',
              backgroundColor: '#334155',
              color: '#ffffff',
              border: 'none',
              cursor: downloading ? 'not-allowed' : 'pointer',
              boxShadow: '0 1px 4px rgba(51, 65, 85, 0.25)',
              transition: 'all 0.16s ease',
            }}
            onMouseEnter={(e) => {
              if (!downloading) e.currentTarget.style.backgroundColor = '#1e293b';
            }}
            onMouseLeave={(e) => {
              if (!downloading) e.currentTarget.style.backgroundColor = '#334155';
            }}
            title="Download complete newsletter document in .docx format"
          >
            {downloading ? (
              <>
                <IconLoader2 size={16} className="animate-spin" />
                <span>Generating Document...</span>
              </>
            ) : (
              <>
                <IconDownload size={16} />
                <span>Download (.docx)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3. Deadline Warning Banner (if within 2 days of period end_date) */}
      {/* {!isViewOnly && deadlineWarning && (
        <div
          style={{
            backgroundColor: '#fffbe6',
            border: '1px solid #ffe58f',
            borderRadius: '12px',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
            marginBottom: '16px',
            boxShadow: '0 2px 8px rgba(217, 119, 6, 0.1)',
          }}
        >
        
          <button
            type="button"
            onClick={() => setDeadlineWarning(false)}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              backgroundColor: '#ffffff',
              border: '1px solid #fde68a',
              color: '#92400e',
              fontSize: '0.8rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
      )} */}

      {/* 4. Finalized Notice Banner (if applicable for GH/Contributors) */}
      {period?.edit === false && !isChUser && !isEditor && (
        <div className="finalized-notice-banner">
          <IconInfoCircle size={17} className="finalized-notice-icon" />
          <span>Submissions are closed. Entries cannot be changed.</span>
        </div>
      )}

      {/* 4. Categories Section Header with Inline Centre Filter */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginTop: '6px',
          marginBottom: '2px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconFolder size={20} style={{ color: '#2563eb' }} />
          <h3 className="categories-section-heading" style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
            Categories
          </h3>
        </div>

        {/* Right side: Tab Switch + Centre / Department Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Segmented Tab Switch: All Categories vs With Entries (placed right before Centre/Dept dropdown) */}
          <div className="category-tab-switcher">
            <button
              type="button"
              onClick={() => setCategoryTab('all')}
              className={`category-tab-btn ${categoryTab === 'all' ? 'active' : ''}`}
              title="View all categories"
            >
              <span>All Categories</span>
              <span className="category-tab-badge">
                {displayedCategories.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCategoryTab('with_entries')}
              className={`category-tab-btn ${categoryTab === 'with_entries' ? 'active-entries' : ''}`}
              title="View only categories with recorded entries"
            >
              <span>With Entries</span>
              <span className="category-tab-badge">
                {categoriesWithEntries.length}
              </span>
            </button>
          </div>

          {/* Centre Filter Dropdown Capsule (for Editor) */}
          {isEditor && (
            <div
              className={`filter-capsule ${mainPageCenterFilter !== 'all' ? 'active-filter' : ''}`}
              style={{
                padding: '4px 10px',
                borderRadius: '8px',
                backgroundColor: mainPageCenterFilter !== 'all' ? '#eff6ff' : '#ffffff',
                border: mainPageCenterFilter !== 'all' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                boxShadow: 'none',
              }}
            >
              <span className="filter-capsule-label">
                <IconBuilding size={14} style={{ color: mainPageCenterFilter !== 'all' ? '#2563eb' : '#64748b' }} />
                Centre
              </span>
              <select
                className="filter-capsule-select"
                value={mainPageCenterFilter}
                onChange={(e) => setMainPageCenterFilter(e.target.value)}
                style={{
                  minWidth: '130px',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  color: mainPageCenterFilter !== 'all' ? '#1d4ed8' : '#334155',
                }}
                title="Filter categories by Centre"
              >
                <option value="all">All Centres ({allPeriodEntries.length})</option>
                {mainPageCenters.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Department Filter Dropdown Capsule (for CH) */}
          {isChUser && (
            <div
              className={`filter-capsule ${mainPageDeptFilter !== 'all' ? 'active-filter' : ''}`}
              style={{
                padding: '4px 10px',
                borderRadius: '8px',
                backgroundColor: mainPageDeptFilter !== 'all' ? '#eff6ff' : '#ffffff',
                border: mainPageDeptFilter !== 'all' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                boxShadow: 'none',
              }}
            >
              <span className="filter-capsule-label">
                <IconUsersGroup size={14} style={{ color: mainPageDeptFilter !== 'all' ? '#2563eb' : '#64748b' }} />
                Dept
              </span>
              <select
                className="filter-capsule-select"
                value={mainPageDeptFilter}
                onChange={(e) => setMainPageDeptFilter(e.target.value)}
                style={{
                  minWidth: '130px',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  color: mainPageDeptFilter !== 'all' ? '#1d4ed8' : '#334155',
                }}
                title="Filter categories by Department"
              >
                <option value="all">All Departments ({allPeriodEntries.length})</option>
                {mainPageDepartments.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name} ({d.count})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 5. Main Categories Accordion Stack */}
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
            Loading categories...
          </p>
        </div>
      ) : error ? (
        <div className="error-message">{error}</div>
      ) : displayedCategories.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px dashed #cbd5e1',
            padding: '36px 24px',
            textAlign: 'center',
            color: '#64748b',
          }}
        >
          <IconFileText size={32} style={{ color: '#94a3b8', margin: '0 auto 8px auto' }} />
          <h4 style={{ margin: 0, color: '#334155' }}>No matching categories</h4>
          <p style={{ margin: '6px 0 14px 0', fontSize: '0.86rem' }}>
            {categorySearchQuery.trim()
              ? `No categories or entries match "${categorySearchQuery}".`
              : 'No categories match the selected filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryTab('all');
              setMainPageCenterFilter('all');
              setMainPageDeptFilter('all');
              setCategorySearchQuery('');
            }}
            style={{
              padding: '6px 16px',
              borderRadius: '8px',
              fontSize: '0.82rem',
              fontWeight: '600',
              backgroundColor: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              cursor: 'pointer',
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="category-accordion-list">
          {categoriesToRender.length === 0 ? (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                border: '1px dashed #cbd5e1',
                padding: '36px 20px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <IconFolder size={32} style={{ color: '#94a3b8' }} />
              <h4 style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: '700' }}>
                {isChUser
                  ? 'No Department Submissions Yet'
                  : categoryTab === 'with_entries'
                    ? 'No categories have entries yet'
                    : 'No matching categories found'}
              </h4>
              <p style={{ margin: 0, color: '#64748b', fontSize: '0.84rem' }}>
                {isChUser
                  ? (mainPageDeptFilter && mainPageDeptFilter !== 'all'
                      ? `No entries submitted by ${mainPageDeptFilter} for this period yet.`
                      : `Departments under ${period?.center || user?.center || 'your Centre'} have not submitted any entries for this period yet.`)
                  : categoryTab === 'with_entries'
                    ? 'Switch to "All Categories" to view or record entries in this period.'
                    : 'Try resetting your search query or department filter.'}
              </p>
              {!isChUser && categoryTab === 'with_entries' && (
                <button
                  type="button"
                  onClick={() => setCategoryTab('all')}
                  style={{
                    marginTop: '6px',
                    padding: '6px 16px',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    cursor: 'pointer',
                  }}
                >
                  View All Categories ({displayedCategories.length})
                </button>
              )}
            </div>
          ) : (
            categoriesToRender.map((category) => {
              const isExpanded = expandedCategoryId === category.id;
              const catEntryCount = categoryEntryCounts[category.id] || 0;

              return (
                <div
                  key={category.id}
                  className={`category-card ${isExpanded ? 'expanded' : ''}`}
                >
                  {/* Accordion Header */}
                  <div
                    className="category-header"
                    onClick={() => handleToggleExpand(category.id)}
                    title={`Click to ${isExpanded ? 'collapse' : 'expand'} ${category.name}`}
                  >
                    <div className="category-header-left">
                      <div className="category-icon-box">
                        <IconFolder size={20} />
                      </div>

                      <div className="category-title-wrap">
                        <div className="category-name-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h4 className="category-name-heading">{category.name}</h4>
                          {category.period_id && (
                            <span className="category-badge-custom">Custom</span>
                          )}
                          {/* Category Entry Count Badge */}
                          <span
                            style={{
                              fontSize: '0.74rem',
                              fontWeight: '700',
                              padding: '2px 8px',
                              borderRadius: '12px',
                              backgroundColor: catEntryCount > 0 ? '#eff6ff' : '#f1f5f9',
                              color: catEntryCount > 0 ? '#1d4ed8' : '#94a3b8',
                              border: catEntryCount > 0 ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title={`${catEntryCount} entries in ${category.name}${mainPageCenterFilter !== 'all' ? ` for ${mainPageCenterFilter}` : ''}`}
                          >
                            {catEntryCount > 0 ? `${catEntryCount} ${catEntryCount === 1 ? 'entry' : 'entries'}` : '0 entries'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Header Right Actions */}
                    <div className="category-header-actions">
                      {/* Delete Custom Category Button (if applicable) */}
                      {!isViewOnly && category.period_id && (
                        <button
                          type="button"
                          className="action-icon-btn"
                          style={{ color: '#dc2626', borderColor: '#fecaca', backgroundColor: '#fef2f2' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomCategory(e, category.id, category.name);
                          }}
                          title="Delete custom category"
                          aria-label="Delete category"
                        >
                          <IconTrash size={15} />
                        </button>
                      )}

                      {/* Expand/Collapse Chevron Indicator */}
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: isExpanded ? '#2563eb' : '#64748b',
                          cursor: 'pointer',
                          borderRadius: '6px',
                          transition: 'all 0.15s ease',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleExpand(category.id);
                        }}
                        title={isExpanded ? 'Collapse category' : 'Expand category'}
                        aria-label={isExpanded ? 'Collapse category' : 'Expand category'}
                      >
                        {isExpanded ? (
                          <IconChevronUp size={20} style={{ color: '#2563eb' }} />
                        ) : (
                          <IconChevronDown size={20} />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Content Section */}
                  {isExpanded && (
                    <div className="category-content-body">
                      {/* List of Entries */}
                      {loadingEntries ? (
                        <div
                          style={{
                            padding: '24px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '10px',
                            color: '#64748b',
                          }}
                        >
                          <IconLoader2 size={20} className="animate-spin text-blue-600" />
                          <span style={{ fontSize: '0.88rem', fontWeight: '600' }}>
                            Loading entries...
                          </span>
                        </div>
                      ) : entriesError ? (
                        <div className="error-message">{entriesError}</div>
                      ) : categoryEntries.length === 0 ? (
                        isViewOnly ? (
                          <div
                            style={{
                              padding: '16px',
                              textAlign: 'center',
                              color: '#64748b',
                              fontSize: '0.88rem',
                              fontStyle: 'italic',
                            }}
                          >
                            No entries recorded for this category.
                          </div>
                        ) : null
                      ) : (() => {
                        const activeCatEntries = categoryEntries.filter((e) => {
                          if (mainPageCenterFilter && mainPageCenterFilter !== 'all') {
                            if ((e.center || '').trim().toLowerCase() !== mainPageCenterFilter.trim().toLowerCase()) return false;
                          }
                          if (mainPageDeptFilter && mainPageDeptFilter !== 'all') {
                            if ((e.group_name || '').trim().toLowerCase() !== mainPageDeptFilter.trim().toLowerCase()) return false;
                          }
                          return true;
                        });

                        const q = categorySearchQuery.trim().toLowerCase();
                        const finalCatEntries = q
                          ? activeCatEntries.filter((e) =>
                            (e.title && e.title.toLowerCase().includes(q)) ||
                            (e.description && e.description.toLowerCase().includes(q)) ||
                            (e.created_by_name && e.created_by_name.toLowerCase().includes(q)) ||
                            (e.group_name && e.group_name.toLowerCase().includes(q)) ||
                            (e.center && e.center.toLowerCase().includes(q))
                          )
                          : activeCatEntries;

                        if (finalCatEntries.length === 0) {
                          return (
                            <div
                              style={{
                                backgroundColor: '#f8fafc',
                                border: '1px dashed #cbd5e1',
                                borderRadius: '10px',
                                padding: '24px 20px',
                                textAlign: 'center',
                              }}
                            >
                              <p style={{ margin: 0, color: '#64748b', fontSize: '0.86rem' }}>
                                No entries in {category.name} match the current filter
                                {mainPageCenterFilter !== 'all' ? ` for Centre "${mainPageCenterFilter}"` : ''}
                                {q ? ` with search "${categorySearchQuery}"` : ''}.
                              </p>
                              {mainPageCenterFilter !== 'all' && (
                                <button
                                  type="button"
                                  onClick={() => setMainPageCenterFilter('all')}
                                  style={{
                                    marginTop: '10px',
                                    padding: '5px 14px',
                                    borderRadius: '6px',
                                    fontSize: '0.8rem',
                                    fontWeight: '600',
                                    backgroundColor: '#eff6ff',
                                    color: '#1d4ed8',
                                    border: '1px solid #bfdbfe',
                                    cursor: 'pointer',
                                  }}
                                >
                                  View entries across all centres ({categoryEntries.length})
                                </button>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            {mainPageCenterFilter !== 'all' && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  backgroundColor: '#f0fdf4',
                                  border: '1px solid #bbf7d0',
                                  padding: '6px 12px',
                                  borderRadius: '6px',
                                  fontSize: '0.78rem',
                                  color: '#166534',
                                  fontWeight: '600',
                                }}
                              >
                                <span>Showing entries for Centre: <strong>{mainPageCenterFilter}</strong> ({finalCatEntries.length} of {categoryEntries.length} entries)</span>
                                <button
                                  type="button"
                                  onClick={() => setMainPageCenterFilter('all')}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#15803d',
                                    textDecoration: 'underline',
                                    cursor: 'pointer',
                                    fontSize: '0.76rem',
                                  }}
                                >
                                  Show All Centres
                                </button>
                              </div>
                            )}
                            {finalCatEntries.map((entry) => (
                              <div key={entry.id} className="entry-card">
                                {editingEntryId === entry.id ? (
                                  /* Inline Edit Form */
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                    <div>
                                      <label
                                        style={{
                                          fontSize: '0.84rem',
                                          fontWeight: '700',
                                          color: '#1f2937',
                                          marginBottom: '4px',
                                          display: 'block',
                                        }}
                                      >
                                        Title <span style={{ color: '#dc2626' }}>*</span>
                                      </label>
                                      <input
                                        type="text"
                                        value={editTitle}
                                        onChange={(e) => setEditTitle(e.target.value)}
                                        placeholder="Entry Title..."
                                        style={{
                                          width: '100%',
                                          padding: '10px 14px',
                                          borderRadius: '6px',
                                          border: '1.5px solid #94a3b8',
                                          fontSize: '0.92rem',
                                          fontWeight: '600',
                                          color: '#0f172a',
                                          outline: 'none',
                                          backgroundColor: '#ffffff',
                                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
                                          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                                        }}
                                        onFocus={(e) => {
                                          e.currentTarget.style.borderColor = '#1e40af';
                                          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(30, 64, 175, 0.15)';
                                        }}
                                        onBlur={(e) => {
                                          e.currentTarget.style.borderColor = '#94a3b8';
                                          e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.06)';
                                        }}
                                      />
                                    </div>

                                    <div>
                                      <label
                                        style={{
                                          fontSize: '0.84rem',
                                          fontWeight: '700',
                                          color: '#1f2937',
                                          marginBottom: '4px',
                                          display: 'block',
                                        }}
                                      >
                                        Description
                                      </label>
                                      <textarea
                                        value={editDescription}
                                        onChange={(e) => setEditDescription(e.target.value)}
                                        placeholder="Entry Description..."
                                        rows="6"
                                        style={{
                                          width: '100%',
                                          minHeight: '140px',
                                          padding: '12px 14px',
                                          borderRadius: '6px',
                                          border: '1.5px solid #94a3b8',
                                          fontSize: '0.9rem',
                                          lineHeight: '1.5',
                                          color: '#0f172a',
                                          outline: 'none',
                                          resize: 'vertical',
                                          backgroundColor: '#ffffff',
                                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
                                          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                                        }}
                                        onFocus={(e) => {
                                          e.currentTarget.style.borderColor = '#1e40af';
                                          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(30, 64, 175, 0.15)';
                                        }}
                                        onBlur={(e) => {
                                          e.currentTarget.style.borderColor = '#94a3b8';
                                          e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.06)';
                                        }}
                                      />
                                    </div>

                                    {/* Attached Photos Management */}
                                    <div>
                                      <label className="photo-section-label" style={{ fontSize: '0.78rem', fontWeight: '700', marginBottom: '6px', display: 'block' }}
                                      >
                                        Photos
                                      </label>
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '580px', marginTop: '4px' }}>
                                        {entry.photos &&
                                          entry.photos.map((photo) => {
                                            const photoUrl = getPhotoUrl(photo);
                                            return (
                                              <div
                                                key={photo.id} className="photo-item-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}
                                              >
                                                <div
                                                  onClick={() => setPreviewPhoto({ url: photoUrl, name: photo.caption || photo.original_filename || 'Photo Preview', caption: photo.caption, raw: photo })}
                                                  className="photo-preview-thumb" style={{ width: '76px', height: '76px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                                  title="Click to preview full size"
                                                >
                                                  <img
                                                    src={photoUrl}
                                                    alt={photo.caption || 'Entry photo'}
                                                    onError={(e) => handleImgError(e, photo)}
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                  />
                                                </div>

                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                  <div
                                                    className="photo-item-filename" style={{ fontSize: '0.78rem', fontWeight: '600', marginBottom: '5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={photo.original_filename}
                                                  >
                                                    {photo.original_filename || 'Attached Photo'}
                                                  </div>
                                                  <input
                                                    type="text"
                                                    className="photo-caption-input"
                                                    defaultValue={photo.caption || ''}
                                                    placeholder="Enter photo caption / title..."
                                                    onBlur={(e) => {
                                                      if (e.target.value !== (photo.caption || '')) {
                                                        handleUpdatePhotoCaption(photo.id, category.id, e.target.value);
                                                      }
                                                    }}
                                                    style={{
                                                      width: '100%',
                                                      maxWidth: '420px',
                                                      padding: '6px 10px',
                                                      fontSize: '0.82rem',
                                                      borderRadius: '6px',
                                                      outline: 'none',
                                                    }}
                                                    title="Click outside to save caption"
                                                  />
                                                </div>

                                                {!isViewOnly && (
                                                  <button
                                                    type="button"
                                                    className="photo-remove-btn"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      handleDeletePhoto(photo.id, category.id, photo.original_filename);
                                                    }}
                                                    style={{
                                                      width: '28px',
                                                      height: '28px',
                                                      borderRadius: '50%',
                                                      cursor: 'pointer',
                                                      display: 'flex',
                                                      alignItems: 'center',
                                                      justifyContent: 'center',
                                                      fontSize: '1.1rem',
                                                      lineHeight: 1,
                                                      flexShrink: 0,
                                                      transition: 'all 0.15s ease',
                                                    }}
                                                    title="Delete photo"
                                                  >
                                                    ×
                                                  </button>
                                                )}
                                              </div>
                                            );
                                          })}

                                        {/* Upload Additional Photo Button */}
                                        {!isViewOnly && (
                                          <div style={{ marginTop: '2px' }}>
                                            <label
                                              htmlFor={`file-input-edit-${entry.id}`}
                                              className="attach-photos-btn" style={{ padding: "7px 14px", borderRadius: "8px", border: "1px dashed #94a3b8", fontSize: "0.82rem", fontWeight: "600", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}
                                              title="Add photo (JPG, PNG, WebP up to 15 MB)"
                                            >
                                              <IconUpload size={16} style={{ color: '#2563eb' }} />
                                              <span>+ Add Photo</span>
                                            </label>
                                            <input
                                              id={`file-input-edit-${entry.id}`}
                                              type="file"
                                              accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
                                              multiple
                                              style={{ display: 'none' }}
                                              onChange={(e) => {
                                                if (e.target.files && e.target.files.length > 0) {
                                                  handleAddPhotoToEntry(
                                                    entry.id,
                                                    category.id,
                                                    e.target.files
                                                  );
                                                  e.target.value = '';
                                                }
                                              }}
                                            />
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveEditEntry(entry.id, category.id)}
                                        disabled={savingEdit}
                                        className="btn-primary"
                                        style={{
                                          padding: '7px 16px',
                                          fontSize: '0.84rem',
                                          fontWeight: '600',
                                          borderRadius: '8px',
                                        }}
                                      >
                                        {savingEdit ? 'Saving...' : 'Save Changes'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingEntryId(null)}
                                        className="btn-secondary"
                                        style={{
                                          padding: '7px 14px',
                                          fontSize: '0.84rem',
                                          fontWeight: '600',
                                          borderRadius: '8px',
                                          backgroundColor: '#f1f5f9',
                                          color: '#475569',
                                          border: '1px solid #cbd5e1',
                                        }}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  /* Standard Entry View */
                                  <>
                                    <div className="entry-card-header">
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <h5 className="entry-title">{entry.title}</h5>
                                        {entry.center && (
                                          <span
                                            className="entry-center-pill"
                                            style={{
                                              fontSize: '0.74rem',
                                              fontWeight: '700',
                                              backgroundColor: '#ecfdf5',
                                              color: '#047857',
                                              border: '1px solid #a7f3d0',
                                              padding: '2px 8px',
                                              borderRadius: '6px',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: '4px',
                                            }}
                                            title={`Centre: ${entry.center}`}
                                          >
                                            🏛️ {entry.center}
                                          </span>
                                        )}
                                        {entry.group_name && (
                                          <span
                                            className="entry-group-pill"
                                            style={{
                                              fontSize: '0.74rem',
                                              fontWeight: '700',
                                              backgroundColor: '#eff6ff',
                                              color: '#1d4ed8',
                                              border: '1px solid #bfdbfe',
                                              padding: '2px 8px',
                                              borderRadius: '6px',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: '4px',
                                            }}
                                            title={`Department: ${entry.group_name}`}
                                          >
                                            🏢 {entry.group_name}
                                          </span>
                                        )}
                                        {canViewAll && (
                                          <span
                                            className="entry-author-pill"
                                            title={`Added by ${entry.created_by_name || `User #${entry.created_by}`}`}
                                          >
                                            👤 {entry.created_by_name || `User #${entry.created_by}`}
                                          </span>
                                        )}
                                      </div>

                                      {/* Action Buttons for Author, GH, or CH */}
                                      {!isViewOnly && (isGhUser || isChUser || entry.created_by === user?.id) && (
                                        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                                          <button
                                            type="button"
                                            onClick={() => handleStartEditEntry(entry)}
                                            className="action-icon-btn"
                                            style={{
                                              width: '30px',
                                              height: '30px',
                                              color: '#2563eb',
                                              borderColor: '#bfdbfe',
                                              backgroundColor: '#eff6ff',
                                            }}
                                            title="Edit entry"
                                            aria-label="Edit entry"
                                          >
                                            <IconEdit size={14} />
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => handleDeleteEntry(entry.id, category.id)}
                                            className="action-icon-btn"
                                            style={{
                                              width: '30px',
                                              height: '30px',
                                              color: '#dc2626',
                                              borderColor: '#fecaca',
                                              backgroundColor: '#fef2f2',
                                            }}
                                            title="Delete entry"
                                            aria-label="Delete entry"
                                          >
                                            <IconTrash size={14} />
                                          </button>
                                        </div>
                                      )}
                                    </div>

                                    {entry.description && (
                                      <p className="entry-description-text">{entry.description}</p>
                                    )}

                                    {/* Entry Photos Gallery */}
                                    <div className="entry-photos-gallery" style={{ alignItems: 'flex-start' }}>
                                      {entry.photos &&
                                        entry.photos.map((photo) => {
                                          const photoUrl = getPhotoUrl(photo);
                                          return (
                                            <div
                                              key={photo.id}
                                              style={{ display: 'flex', flexDirection: 'column', width: '90px', gap: '3px' }}
                                            >
                                              <div
                                                className="entry-photo-card"
                                                onClick={() => setPreviewPhoto({ url: photoUrl, name: photo.caption || photo.original_filename || 'Photo Preview', caption: photo.caption, raw: photo })}
                                                style={{ cursor: 'pointer', width: '100%', height: '80px' }}
                                                title={photo.caption ? `${photo.caption} (Click to preview)` : 'Click to preview image'}
                                              >
                                                <img
                                                  src={photoUrl}
                                                  alt={photo.caption || 'Entry photo'}
                                                  onError={(e) => handleImgError(e, photo)}
                                                />
                                                {!isViewOnly && (
                                                  <button
                                                    type="button"
                                                    className="photo-delete-btn"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      handleDeletePhoto(photo.id, category.id, photo.original_filename);
                                                    }}
                                                    title="Delete photo"
                                                    aria-label="Delete photo"
                                                  >
                                                    <IconX size={11} strokeWidth={2.5} />
                                                  </button>
                                                )}
                                              </div>
                                              {photo.caption && (
                                                <span
                                                  style={{
                                                    fontSize: '0.72rem',
                                                    color: '#475569',
                                                    textAlign: 'center',
                                                    lineHeight: 1.25,
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                    padding: '0 2px',
                                                  }}
                                                  title={photo.caption}
                                                >
                                                  {photo.caption}
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })}

                                      {/* Upload Additional Photo Button */}
                                      {!isViewOnly && (
                                        <label className="photo-upload-slot" title="Add photo (JPG, PNG, WebP up to 15 MB)">
                                          <IconUpload size={16} />
                                          <span>+ Photo</span>
                                          <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
                                            multiple
                                            style={{ display: 'none' }}
                                            onChange={(e) => {
                                              if (e.target.files && e.target.files.length > 0) {
                                                handleAddPhotoToEntry(
                                                  entry.id,
                                                  category.id,
                                                  e.target.files
                                                );
                                                e.target.value = '';
                                              }
                                            }}
                                          />
                                        </label>
                                      )}
                                    </div>

                                    {/* Footer Timestamp Metadata */}
                                    <div className="entry-footer-meta">
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        <IconClock size={13} />
                                        <span>
                                          Added by{' '}
                                          <strong style={{ color: '#475569' }}>
                                            {entry.created_by_name || `User #${entry.created_by}`}
                                          </strong>
                                          {entry.created_at && (
                                            <>
                                              {' '}on{' '}
                                              {new Date(entry.created_at).toLocaleString('en-US', {
                                                month: 'short',
                                                day: 'numeric',
                                                year: 'numeric',
                                                hour: 'numeric',
                                                minute: '2-digit',
                                                hour12: true,
                                              })}
                                            </>
                                          )}
                                        </span>
                                      </div>

                                      {entry.updated_at && entry.updated_at !== entry.created_at && (
                                        <span>
                                          • Edited by {entry.updated_by_name || `User #${entry.updated_by}`}
                                        </span>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Add New Entry Mini-Form Box */}
                      {!isViewOnly && (
                        <div className="add-entry-box">
                          <h5 className="add-entry-title">
                            <IconPlus size={16} style={{ color: '#2563eb' }} />
                            <span>Add New Entry to {category.name}</span>
                          </h5>

                          {addError && (
                            <div className="error-message" style={{ fontSize: '0.82rem', margin: 0 }}>
                              {addError}
                            </div>
                          )}

                          <form
                            onSubmit={(e) => handleAddEntrySubmit(e, category.id)}
                            style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <label style={{ fontSize: '13px', fontWeight: '700', color: '#1f2937' }}>
                                Entry Title <span style={{ color: '#dc2626' }}>*</span>
                              </label>
                              <input
                                type="text"
                                placeholder="Enter title (e.g. Development of High Speed Milling Spindle)"
                                value={newTitle}
                                onChange={(e) => setNewTitle(e.target.value)}
                                required
                                style={{
                                  padding: '10px 14px',
                                  borderRadius: '6px',
                                  border: '1.5px solid #94a3b8',
                                  fontSize: '14px',
                                  outline: 'none',
                                  backgroundColor: '#ffffff',
                                  color: '#0f172a',
                                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
                                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                                }}
                                onFocus={(e) => {
                                  e.currentTarget.style.borderColor = '#1e40af';
                                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(30, 64, 175, 0.15)';
                                }}
                                onBlur={(e) => {
                                  e.currentTarget.style.borderColor = '#94a3b8';
                                  e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.06)';
                                }}
                              />
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <label style={{ fontSize: '13px', fontWeight: '700', color: '#1f2937' }}>
                                Description (optional)
                              </label>
                              <textarea
                                placeholder="Enter detailed description, project scope, or key accomplishments..."
                                value={newDescription}
                                onChange={(e) => setNewDescription(e.target.value)}
                                rows="6"
                                style={{
                                  width: '100%',
                                  minHeight: '140px',
                                  padding: '12px 14px',
                                  borderRadius: '6px',
                                  border: '1.5px solid #94a3b8',
                                  fontSize: '14px',
                                  lineHeight: '1.5',
                                  outline: 'none',
                                  backgroundColor: '#ffffff',
                                  color: '#0f172a',
                                  resize: 'vertical',
                                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
                                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                                }}
                                onFocus={(e) => {
                                  e.currentTarget.style.borderColor = '#1e40af';
                                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(30, 64, 175, 0.15)';
                                }}
                                onBlur={(e) => {
                                  e.currentTarget.style.borderColor = '#94a3b8';
                                  e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.06)';
                                }}
                              />
                            </div>

                            {/* Optional Photo Attachment */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <input
                                  id={`file-input-new-${category.id}`}
                                  type="file"
                                  accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
                                  multiple
                                  style={{ display: 'none' }}
                                  onChange={async (e) => {
                                    if (e.target.files && e.target.files.length > 0) {
                                      try {
                                        const processedFiles = await validateAndCompressFiles(e.target.files);
                                        setNewFiles((prev) => [...prev, ...processedFiles]);
                                      } catch (err) {
                                        alert(err.message || 'Failed to process files.');
                                      }
                                      e.target.value = '';
                                    }
                                  }}
                                />
                                <label
                                  htmlFor={`file-input-new-${category.id}`}
                                  className="attach-photos-btn" style={{ padding: "7px 14px", borderRadius: "8px", fontSize: "0.82rem", fontWeight: "600", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}
                                >
                                  <IconCamera size={16} style={{ color: '#2563eb' }} />
                                  <span>
                                    {newFiles.length > 0
                                      ? `Attach Photos (${newFiles.length} selected)`
                                      : 'Attach Photos (Optional)'}
                                  </span>
                                </label>
                              </div>

                              {/* Attached Files List with Caption Fields */}
                              {newFiles.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: '580px' }}>
                                    <span className="photo-section-label" style={{ fontSize: "0.8rem", fontWeight: "600" }}>Attached Photos & Captions ({newFiles.length})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setNewFiles([]);
                                        setNewPhotoCaptions({});
                                      }}
                                      style={{
                                        background: 'none',
                                        border: 'none',
                                        color: '#dc2626',
                                        cursor: 'pointer',
                                        fontSize: '0.78rem',
                                        fontWeight: '600',
                                        padding: 0,
                                      }}
                                    >
                                      Clear all
                                    </button>
                                  </div>

                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {newFiles.map((file, idx) => (
                                      <div
                                        key={idx} className="photo-item-card" style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px", borderRadius: "8px", maxWidth: "580px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}
                                      >
                                        <div
                                          onClick={() => setPreviewPhoto({ url: URL.createObjectURL(file), name: file.name, caption: newPhotoCaptions[idx] })}
                                          className="photo-preview-thumb" style={{ width: '76px', height: '76px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                          title="Click to preview full size"
                                        >
                                          <img
                                            src={URL.createObjectURL(file)}
                                            alt={file.name}
                                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                            onLoad={(e) => URL.revokeObjectURL(e.target.src)}
                                          />
                                        </div>

                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <div
                                            className="photo-item-filename" style={{ fontSize: "0.78rem", fontWeight: "600", marginBottom: "5px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={file.name}
                                          >
                                            {file.name}
                                          </div>
                                          <input
                                            type="text"
                                            className="photo-caption-input"
                                            value={newPhotoCaptions[idx] || ''}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setNewPhotoCaptions((prev) => ({ ...prev, [idx]: val }));
                                            }}
                                            placeholder="Enter photo caption / title..."
                                            style={{
                                              width: '100%',
                                              maxWidth: '420px',
                                              padding: '6px 10px',
                                              fontSize: '0.82rem',
                                              borderRadius: '6px',
                                              outline: 'none',
                                            }}
                                          />
                                        </div>

                                        <button
                                          type="button"
                                          className="photo-remove-btn"
                                          onClick={() => {
                                            setNewFiles((prev) => prev.filter((_, i) => i !== idx));
                                            setNewPhotoCaptions((prev) => {
                                              const updated = { ...prev };
                                              delete updated[idx];
                                              return updated;
                                            });
                                          }}
                                          style={{
                                            width: '28px',
                                            height: '28px',
                                            borderRadius: '50%',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: '1.1rem',
                                            lineHeight: 1,
                                            flexShrink: 0,
                                            transition: 'all 0.15s ease',
                                          }}
                                          title="Remove photo"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                              <button
                                type="submit"
                                disabled={submittingNew}
                                className="btn-primary"
                                style={{
                                  padding: '8px 18px',
                                  fontSize: '0.86rem',
                                  fontWeight: '600',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  borderRadius: '8px',
                                }}
                              >
                                {submittingNew ? (
                                  <>
                                    <IconLoader2 size={16} className="animate-spin" />
                                    <span>Saving Entry...</span>
                                  </>
                                ) : (
                                  <>
                                    <IconPlus size={16} />
                                    <span>Save</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </form>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* "+ Add Custom Category" Button */}
          {!isViewOnly && (
            <div
              className="add-custom-cat-card"
              onClick={() => {
                setOtherTitle('');
                setOtherError('');
                setShowOtherModal(true);
              }}
              role="button"
              tabIndex={0}
              title="Add a custom category for this newsletter edition"
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: '#eff6ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <IconPlus size={16} strokeWidth={2.5} />
              </div>
              <span>Add Custom Category</span>
            </div>
          )}
        </div>
      )}

      {/* 6. Modal for Custom "Other" Category */}
      {showOtherModal && (
        <div className="modal-backdrop" onClick={() => setShowOtherModal(false)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '460px',
              width: '100%',
              animation: 'profilePopIn 0.18s ease-out',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#0f172a' }}>
                Add Custom Category
              </h3>
              <button
                type="button"
                onClick={() => setShowOtherModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '4px',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.84rem', color: '#64748b', marginBottom: '16px', lineHeight: '1.4' }}>
              This category will be attached <strong>specifically to {displayPeriodTitle}</strong>.
            </p>

            {otherError && (
              <div className="error-message" style={{ marginBottom: '12px', fontSize: '0.82rem' }}>
                {otherError}
              </div>
            )}

            <form onSubmit={handleAddOtherCategory}>
              <div className="form-field" style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: '700', color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Category Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Special Workshop, Guest Lecture, Industrial Visit"
                  value={otherTitle}
                  onChange={(e) => setOtherTitle(e.target.value)}
                  autoFocus
                  required
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.9rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div className="form-buttons" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowOtherModal(false)}
                  className="btn-secondary"
                  style={{
                    padding: '8px 16px',
                    fontSize: '0.86rem',
                    borderRadius: '8px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#475569',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={creatingOther}
                  style={{
                    padding: '8px 18px',
                    fontSize: '0.86rem',
                    borderRadius: '8px',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: '600',
                  }}
                >
                  {creatingOther ? 'Creating...' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Newsletter Preview & Contributor Filter Modal */}
      {showPreviewModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowPreviewModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '920px',
              maxHeight: '90vh',
              backgroundColor: '#f8fafc',
              borderRadius: '16px',
              border: '1px solid #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              padding: 0,
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '18px 24px',
                backgroundColor: '#ffffff',
                borderBottom: '1px solid #e2e8f0',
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
                    borderRadius: '10px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconEye size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: '#0f172a' }}>
                    {canViewAll
                      ? (previewCategory ? `${previewCategory.name} — Category Preview` : 'Newsletter Document Preview')
                      : (previewCategory ? `${previewCategory.name} — My Entries Preview` : 'My Newsletter Entries Preview')}
                  </h3>
                  {/* <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                    {canViewAll
                      ? (previewCategory
                        ? `Previewing formatted entries and contributors specifically for ${previewCategory.name}`
                        : 'Preview formatted layout matching the exported Word (.docx) document across all contributors')
                      : (previewCategory
                        ? `Previewing your submitted entries in ${previewCategory.name}`
                        : 'Previewing your formatted newsletter entries matching the exported Word (.docx) document')}
                  </p> */}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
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
                title="Close"
              >
                <IconX size={20} />
              </button>
            </div>

            {/* Filter Selector Bar — By Centre for Editor, or by Contributor for Non-Editor */}
            <div
              style={{
                padding: '12px 24px',
                backgroundColor: '#ffffff',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    color: '#475569',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <IconFilter size={14} style={{ color: '#2563eb' }} />
                  <span>{isEditor ? 'Filter by Centre:' : (isChUser ? 'Filter by Department:' : (canViewAll ? 'Filter by Contributor:' : 'My Entries:'))}</span>
                </span>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  {isEditor
                    ? `${previewCenters.length} centre${previewCenters.length === 1 ? '' : 's'} contributed ${previewCategory ? `in ${previewCategory.name}` : 'to this edition'}`
                    : isChUser
                      ? `${previewDepartments.length} department${previewDepartments.length === 1 ? '' : 's'} contributed ${previewCategory ? `in ${previewCategory.name}` : 'to this edition'}`
                      : canViewAll
                        ? `${contributors.length} member${contributors.length === 1 ? '' : 's'} contributed ${previewCategory ? `in ${previewCategory.name}` : 'to this edition'}`
                        : `Showing entries for ${user.name || user.email}`}
                </span>
              </div>

              {isEditor ? (
                /* Editor Centre-Based Filter Pills */
                loadingPreviewData ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', color: '#64748b', fontSize: '0.84rem' }}>
                    <IconLoader2 size={16} className="animate-spin text-blue-600" />
                    <span>Loading centres...</span>
                  </div>
                ) : previewCenters.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: '#64748b', padding: '4px 0' }}>
                    No centres have contributed entries yet {previewCategory ? `in ${previewCategory.name}` : 'for this newsletter edition'}.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                      maxHeight: '80px',
                      overflowY: 'auto',
                      padding: '2px 0',
                    }}
                  >
                    {/* "All Centres" Pill */}
                    <button
                      type="button"
                      onClick={() => setSelectedCenterFilter('all')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '0.82rem',
                        fontWeight: '600',
                        border: selectedCenterFilter === 'all' || !selectedCenterFilter ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        backgroundColor: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#eff6ff' : '#ffffff',
                        color: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#1d4ed8' : '#334155',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        transition: 'all 0.15s ease',
                        boxShadow: selectedCenterFilter === 'all' || !selectedCenterFilter ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                      }}
                      title="View all combined contributions across all centres"
                    >
                      <IconBuilding size={14} style={{ color: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#2563eb' : '#64748b' }} />
                      <span>All Centres</span>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '10px',
                          backgroundColor: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#bfdbfe' : '#f1f5f9',
                          color: selectedCenterFilter === 'all' || !selectedCenterFilter ? '#1e40af' : '#64748b',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                        }}
                      >
                        {previewEntries.length}
                      </span>
                    </button>

                    {/* Individual Centre Pills — Multiple contributors from same centre aggregated here */}
                    {previewCenters.map((c) => {
                      const isSelected = selectedCenterFilter.toLowerCase() === c.name.toLowerCase();
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => setSelectedCenterFilter(c.name)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: '20px',
                            fontSize: '0.82rem',
                            fontWeight: '600',
                            border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                            color: isSelected ? '#1d4ed8' : '#334155',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            transition: 'all 0.15s ease',
                            boxShadow: isSelected ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                          }}
                          title={`Centre: ${c.name} — ${c.count} total entries across all members`}
                        >
                          <IconBuilding size={14} style={{ color: isSelected ? '#2563eb' : '#64748b' }} />
                          <span>{c.name}</span>
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: '10px',
                              backgroundColor: isSelected ? '#bfdbfe' : '#f1f5f9',
                              color: isSelected ? '#1e40af' : '#64748b',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                            }}
                          >
                            {c.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : isChUser ? (
                /* CH Department-Based Filter Pills */
                loadingPreviewData ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', color: '#64748b', fontSize: '0.84rem' }}>
                    <IconLoader2 size={16} className="animate-spin text-blue-600" />
                    <span>Loading departments...</span>
                  </div>
                ) : previewDepartments.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: '#64748b', padding: '4px 0' }}>
                    No departments have contributed entries yet {previewCategory ? `in ${previewCategory.name}` : 'for this newsletter edition'}.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                      maxHeight: '80px',
                      overflowY: 'auto',
                      padding: '2px 0',
                    }}
                  >
                    {/* "All Departments" Pill */}
                    <button
                      type="button"
                      onClick={() => setSelectedDeptFilter('all')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '0.82rem',
                        fontWeight: '600',
                        border: selectedDeptFilter === 'all' || !selectedDeptFilter ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        backgroundColor: selectedDeptFilter === 'all' || !selectedDeptFilter ? '#eff6ff' : '#ffffff',
                        color: selectedDeptFilter === 'all' || !selectedDeptFilter ? '#1d4ed8' : '#334155',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        transition: 'all 0.15s ease',
                        boxShadow: selectedDeptFilter === 'all' || !selectedDeptFilter ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                      }}
                      title="View all contributions across all departments"
                    >
                      <IconUsersGroup size={14} style={{ color: selectedDeptFilter === 'all' || !selectedDeptFilter ? '#2563eb' : '#64748b' }} />
                      <span>All Departments</span>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '10px',
                          backgroundColor: selectedDeptFilter === 'all' || !selectedDeptFilter ? '#bfdbfe' : '#f1f5f9',
                          color: selectedDeptFilter === 'all' || !selectedDeptFilter ? '#1e40af' : '#64748b',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                        }}
                      >
                        {previewEntries.length}
                      </span>
                    </button>

                    {/* Individual Department Pills */}
                    {previewDepartments.map((d) => {
                      const isSelected = selectedDeptFilter.toLowerCase() === d.name.toLowerCase();
                      return (
                        <button
                          key={d.name}
                          type="button"
                          onClick={() => setSelectedDeptFilter(d.name)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: '20px',
                            fontSize: '0.82rem',
                            fontWeight: '600',
                            border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                            color: isSelected ? '#1d4ed8' : '#334155',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            transition: 'all 0.15s ease',
                            boxShadow: isSelected ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                          }}
                          title={`Department: ${d.name} — ${d.count} total entries`}
                        >
                          <IconUsersGroup size={14} style={{ color: isSelected ? '#2563eb' : '#64748b' }} />
                          <span>{d.name}</span>
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: '10px',
                              backgroundColor: isSelected ? '#bfdbfe' : '#f1f5f9',
                              color: isSelected ? '#1e40af' : '#64748b',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                            }}
                          >
                            {d.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                /* Non-Editor Contributor Pills */
                loadingContributors ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', color: '#64748b', fontSize: '0.84rem' }}>
                    <IconLoader2 size={16} className="animate-spin text-blue-600" />
                    <span>Loading contributors...</span>
                  </div>
                ) : contributors.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: '#64748b', padding: '4px 0' }}>
                    {canViewAll
                      ? `No members have contributed entries yet ${previewCategory ? `in ${previewCategory.name}` : 'for this newsletter edition'}.`
                      : `You have not contributed any entries yet ${previewCategory ? `in ${previewCategory.name}` : 'for this edition'}.`}
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                      maxHeight: '80px',
                      overflowY: 'auto',
                      padding: '2px 0',
                    }}
                  >
                    {/* "All Contributions" Pill — available for GH / canViewAll users */}
                    {canViewAll && (
                      <button
                        type="button"
                        onClick={() => setSelectedContributorId('all')}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '20px',
                          fontSize: '0.82rem',
                          fontWeight: '600',
                          border: selectedContributorId === 'all' || !selectedContributorId ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                          backgroundColor: selectedContributorId === 'all' || !selectedContributorId ? '#eff6ff' : '#ffffff',
                          color: selectedContributorId === 'all' || !selectedContributorId ? '#1d4ed8' : '#334155',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.15s ease',
                          boxShadow: selectedContributorId === 'all' || !selectedContributorId ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                        }}
                        title="View all combined contributions from all members"
                      >
                        <IconUsersGroup size={14} style={{ color: selectedContributorId === 'all' || !selectedContributorId ? '#2563eb' : '#64748b' }} />
                        <span>All Contributions</span>
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '10px',
                            backgroundColor: selectedContributorId === 'all' || !selectedContributorId ? '#bfdbfe' : '#f1f5f9',
                            color: selectedContributorId === 'all' || !selectedContributorId ? '#1e40af' : '#64748b',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                          }}
                        >
                          {previewEntries.length}
                        </span>
                      </button>
                    )}

                    {/* Individual Contributor Pills — show active contributors for GH, or self for member */}
                    {contributors.map((c) => {
                      const isSelected = selectedContributorId === c.id;
                      const isUserGh = c.role?.trim().toLowerCase() === 'gh';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedContributorId(c.id)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: '20px',
                            fontSize: '0.82rem',
                            fontWeight: '600',
                            border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                            color: isSelected ? '#1d4ed8' : '#334155',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            transition: 'all 0.15s ease',
                            boxShadow: isSelected ? '0 1px 4px rgba(37,99,235,0.2)' : 'none',
                          }}
                          title={`${c.name} (${isUserGh ? 'Group Head' : c.designation || 'Member'}) — ${c.entry_count} entries`}
                        >
                          <IconUser size={14} style={{ color: isSelected ? '#2563eb' : '#64748b' }} />
                          <span>{!canViewAll && c.id === user.id ? `My Entries (${c.name})` : c.name}</span>
                          {isUserGh && (
                            <span
                              style={{
                                padding: '1px 5px',
                                borderRadius: '4px',
                                backgroundColor: '#fef3c7',
                                color: '#92400e',
                                fontSize: '0.68rem',
                                fontWeight: '800',
                                border: '1px solid #fde68a',
                              }}
                            >
                              GH
                            </span>
                          )}
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: '10px',
                              backgroundColor: isSelected ? '#bfdbfe' : '#f1f5f9',
                              color: isSelected ? '#1e40af' : '#64748b',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                            }}
                          >
                            {c.entry_count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              )}
            </div>

            {/* Document Paper Sheet Body */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                backgroundColor: '#cbd5e1',
                padding: '24px 16px',
              }}
            >
              {loadingPreviewData ? (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    padding: '60px 24px',
                    textAlign: 'center',
                    maxWidth: '780px',
                    margin: '0 auto',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '12px',
                    color: '#64748b',
                  }}
                >
                  <IconLoader2 size={32} className="animate-spin text-blue-600" />
                  <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>Loading preview document...</span>
                </div>
              ) : (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    maxWidth: '780px',
                    margin: '0 auto',
                    borderRadius: '6px',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                    padding: '40px 48px',
                    fontFamily: 'Calibri, Inter, sans-serif',
                    minHeight: '450px',
                  }}
                >
                  {/* Document Header Line */}
                  <div
                    style={{
                      borderBottom: '2px solid #0f172a',
                      paddingBottom: '12px',
                      marginBottom: '24px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}
                  >
                    <div>
                      <h2
                        style={{
                          margin: 0,
                          fontSize: '1.25rem',
                          fontWeight: '800',
                          color: '#0f172a',
                          lineHeight: '1.3',
                        }}
                      >
                        {previewCategory ? `${previewCategory.name} — Event Details` : displayPeriodTitle}
                      </h2>
                      <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>Department: <strong>{isEditor ? 'All Departments' : isChUser ? (selectedDeptFilter === 'all' || !selectedDeptFilter ? 'All Departments' : selectedDeptFilter) : (period?.group_name || user?.group || user?.group_name || 'General')}</strong></span>
                        {previewCategory && (
                          <>
                            <span>•</span>
                            <span style={{ color: '#2563eb', fontWeight: '700' }}>📁 Category: {previewCategory.name}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: '700',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        {isEditor
                          ? `Centre: ${selectedCenterFilter === 'all' || !selectedCenterFilter ? 'All Centres' : selectedCenterFilter}`
                          : isChUser
                            ? `Department: ${selectedDeptFilter === 'all' || !selectedDeptFilter ? 'All Departments' : selectedDeptFilter}`
                            : `Contributor: ${selectedContributorId === 'all' || !selectedContributorId ? 'All Contributions' : (contributors.find((c) => c.id === Number(selectedContributorId))?.name || user?.name || 'Contributor')}`}
                      </span>
                    </div>
                  </div>

                  {/* Render Entries Grouped by Category */}
                  {(() => {
                    const activeEntries = isEditor
                      ? (selectedCenterFilter && selectedCenterFilter !== 'all'
                        ? previewEntries.filter(
                          (e) =>
                            (e.center || contributors.find((c) => c.id === e.created_by)?.center || 'Main')
                              .trim()
                              .toLowerCase() === selectedCenterFilter.trim().toLowerCase()
                        )
                        : previewEntries)
                      : isChUser
                        ? (selectedDeptFilter && selectedDeptFilter !== 'all'
                          ? previewEntries.filter(
                            (e) =>
                              (e.group_name || e.department || contributors.find((c) => c.id === e.created_by)?.group || 'General')
                                .trim()
                                .toLowerCase() === selectedDeptFilter.trim().toLowerCase()
                          )
                          : previewEntries)
                        : ((selectedContributorId && selectedContributorId !== 'all')
                          ? previewEntries.filter((e) => e.created_by === Number(selectedContributorId))
                          : previewEntries);

                    if (activeEntries.length === 0) {
                      return (
                        <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                          <IconFileText size={36} style={{ color: '#94a3b8', margin: '0 auto 10px auto' }} />
                          <h4 style={{ margin: 0, color: '#334155' }}>No entries found</h4>
                          <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem' }}>
                            {isEditor
                              ? (selectedCenterFilter === 'all'
                                ? `No entries have been submitted ${previewCategory ? `in ${previewCategory.name}` : 'for this newsletter edition'} yet.`
                                : `No entries found for Centre "${selectedCenterFilter}" ${previewCategory ? `in ${previewCategory.name}` : 'for this edition'}.`)
                              : isChUser
                                ? (selectedDeptFilter === 'all'
                                  ? `No department submissions ${previewCategory ? `in ${previewCategory.name}` : 'for this newsletter edition'} yet.`
                                  : `No entries found for Department "${selectedDeptFilter}" ${previewCategory ? `in ${previewCategory.name}` : 'for this edition'}.`)
                                : canViewAll
                                  ? (contributors.length === 0
                                    ? previewCategory
                                      ? `No members have contributed entries in ${previewCategory.name} yet.`
                                      : 'No members have contributed entries to this newsletter edition yet.'
                                    : `This contributor has not submitted any entries ${previewCategory ? `in ${previewCategory.name}` : 'for this edition'}.`)
                                  : `You have not submitted any entries ${previewCategory ? `in ${previewCategory.name}` : 'for this edition'} yet.`}
                          </p>
                        </div>
                      );
                    }

                    // Group by target categories (either only the selected category or all categories)
                    const targetCategories = previewCategory
                      ? categories.filter((c) => c.id === previewCategory.id)
                      : categories;

                    let globalEntryIndex = 1;
                    return targetCategories.map((cat) => {
                      const catEntries = activeEntries.filter((e) => e.category_id === cat.id);
                      if (catEntries.length === 0) return null;

                      return (
                        <div key={cat.id} style={{ marginBottom: '28px' }}>
                          {/* Category Header */}
                          <div
                            style={{
                              backgroundColor: '#f8fafc',
                              borderLeft: '4px solid #2563eb',
                              padding: '6px 12px',
                              marginBottom: '16px',
                              borderRadius: '0 6px 6px 0',
                            }}
                          >
                            <h3
                              style={{
                                margin: 0,
                                fontSize: '1.02rem',
                                fontWeight: '700',
                                color: '#1e293b',
                              }}
                            >
                              {cat.name}
                            </h3>
                          </div>

                          {/* Entries in Category */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            {catEntries.map((entry) => {
                              const itemNumber = globalEntryIndex++;
                              const entryCenter = (
                                entry.center ||
                                contributors.find((c) => c.id === entry.created_by)?.center ||
                                ''
                              ).trim();
                              return (
                                <div key={entry.id} style={{ paddingLeft: '8px' }}>
                                  {/* Title & Author Attribution */}
                                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                                    <h4
                                      style={{
                                        margin: 0,
                                        fontSize: '0.98rem',
                                        fontWeight: '700',
                                        color: '#0f172a',
                                      }}
                                    >
                                      {itemNumber}. {entry.title}
                                    </h4>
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
                                        title={`Centre: ${entryCenter}`}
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
                                        title={`Department: ${entry.group_name}`}
                                      >
                                        🏢 {entry.group_name}
                                      </span>
                                    )}
                                    {(isEditor || selectedContributorId === 'all') && (
                                      <span
                                        style={{
                                          fontSize: '0.74rem',
                                          color: '#2563eb',
                                          backgroundColor: '#eff6ff',
                                          padding: '2px 8px',
                                          borderRadius: '12px',
                                          fontWeight: '600',
                                        }}
                                      >
                                        👤 {entry.created_by_name || `User #${entry.created_by}`}
                                      </span>
                                    )}
                                  </div>

                                  {/* Description Text */}
                                  {entry.description && (
                                    <p
                                      style={{
                                        margin: '6px 0 10px 0',
                                        fontSize: '0.9rem',
                                        lineHeight: '1.5',
                                        color: '#334155',
                                        whiteSpace: 'pre-wrap',
                                      }}
                                    >
                                      {entry.description}
                                    </p>
                                  )}

                                  {/* Photos Layout (Standard Centered Word Layout) */}
                                  {entry.photos && entry.photos.length > 0 && (
                                    <div
                                      style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        gap: '12px',
                                        marginTop: '10px',
                                      }}
                                    >
                                      {entry.photos.map((photo) => {
                                        const photoUrl = getPhotoUrl(photo);
                                        return (
                                          <div
                                            key={photo.id}
                                            style={{
                                              width: 'fit-content',
                                              maxWidth: '540px',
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
                                            onClick={() => setPreviewPhoto({ url: photoUrl, name: photo.caption || photo.original_filename || 'Photo Preview', caption: photo.caption, raw: photo })}
                                            title="Click to view full size on big screen"
                                          >
                                            <img
                                              src={photoUrl}
                                              alt={photo.caption || 'Entry Photo'}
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
                                            {photo.caption && (
                                              <div
                                                style={{
                                                  fontSize: '0.82rem',
                                                  fontStyle: 'italic',
                                                  color: '#475569',
                                                  marginTop: '6px',
                                                  textAlign: 'center',
                                                }}
                                              >
                                                Figure: {photo.caption}
                                              </div>
                                            )}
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
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div
              style={{
                padding: '14px 24px',
                backgroundColor: '#ffffff',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                {isEditor
                  ? (selectedCenterFilter === 'all' || !selectedCenterFilter
                    ? `Showing ${previewEntries.length} entries from ${previewCenters.length} centre(s)${previewCategory ? ` in ${previewCategory.name}` : ''}`
                    : `Showing entries for Centre: ${selectedCenterFilter}${previewCategory ? ` in ${previewCategory.name}` : ''}`)
                  : canViewAll
                    ? (selectedContributorId === 'all' || !selectedContributorId
                      ? `Showing ${previewEntries.length} entries from ${contributors.length} contributor(s)${previewCategory ? ` in ${previewCategory.name}` : ''}`
                      : `Showing entries for: ${contributors.find((c) => c.id === Number(selectedContributorId))?.name || 'Contributor'}${previewCategory ? ` in ${previewCategory.name}` : ''}`)
                    : `Showing your entries${previewCategory ? ` in ${previewCategory.name}` : ''}`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. Image Lightbox Big Screen Preview Modal */}
      {previewPhoto && (
        <div
          className="modal-backdrop"
          onClick={() => setPreviewPhoto(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: '94vw',
              maxHeight: '94vh',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#0f172a',
              padding: '16px',
              borderRadius: '16px',
              border: '1px solid #334155',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6)',
              boxSizing: 'border-box',
            }}
          >
            {/* Header bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
                paddingBottom: '8px',
                borderBottom: '1px solid #334155',
                gap: '12px',
              }}
            >
              <span
                style={{
                  color: '#f8fafc',
                  fontSize: '0.92rem',
                  fontWeight: '600',
                  maxWidth: '65vw',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {previewPhoto.caption ? `Figure: ${previewPhoto.caption}` : (previewPhoto.name || 'Photo Preview')}
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <a
                  href={previewPhoto.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: '#93c5fd',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    textDecoration: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(59, 130, 246, 0.15)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  title="Open original file in new tab"
                >
                  <span>Open Full Size ↗</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: '#334155',
                    color: '#ffffff',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 'bold',
                    transition: 'background-color 0.15s',
                  }}
                  title="Close (Esc)"
                >
                  <IconX size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable image viewport to accommodate high-res photos */}
            <div
              style={{
                maxWidth: '90vw',
                maxHeight: 'calc(88vh - 65px)',
                overflow: 'auto',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: '8px',
                backgroundColor: '#020617',
                padding: '8px',
              }}
            >
              <img
                src={previewPhoto.url}
                alt={previewPhoto.name || 'Photo preview'}
                onError={(e) => handleImgError(e, previewPhoto.raw || { file_path: previewPhoto.url })}
                style={{
                  maxWidth: '100%',
                  maxHeight: 'calc(84vh - 75px)',
                  objectFit: 'contain',
                  borderRadius: '6px',
                  display: 'block',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 9. React Confirmation Dialog Modal */}
      {confirmDialog.isOpen && (
        <div
          className="modal-backdrop"
          onClick={closeConfirmDialog}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '430px',
              backgroundColor: '#ffffff',
              padding: '24px',
              borderRadius: '18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.22), 0 0 1px 1px rgba(0,0,0,0.06)',
              boxSizing: 'border-box',
              animation: 'profilePopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            {/* Warning Icon Badge */}
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                backgroundColor: '#fef2f2',
                border: '1px solid #fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <IconAlertTriangle size={28} strokeWidth={2.2} />
            </div>

            {/* Title */}
            <h3
              style={{
                margin: '0 0 8px 0',
                color: '#0f172a',
                fontSize: '1.2rem',
                fontWeight: '700',
              }}
            >
              {confirmDialog.title}
            </h3>

            {/* Message */}
            <p
              style={{
                margin: '0 0 24px 0',
                color: '#64748b',
                fontSize: '0.92rem',
                lineHeight: '1.5',
                padding: '0 8px',
              }}
            >
              {confirmDialog.message}
            </p>

            {/* Action Buttons */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                width: '100%',
              }}
            >
              <button
                type="button"
                onClick={closeConfirmDialog}
                style={{
                  flex: '1',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#f1f5f9';
                  e.currentTarget.style.borderColor = '#94a3b8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                }}
              >
                {confirmDialog.cancelText}
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (confirmDialog.onConfirm) {
                    await confirmDialog.onConfirm();
                  }
                  closeConfirmDialog();
                }}
                style={{
                  flex: '1',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  boxShadow: '0 2px 10px rgba(220, 38, 38, 0.3)',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.filter = 'brightness(1.08)';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.filter = 'none';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                {confirmDialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finalize Newsletter Confirmation Modal (matching clean delete modal style) */}
      {showFinalizeModal && (() => {
        const hasNoEntries = allPeriodEntries.length === 0;
        const isBlocked = hasNoEntries || Boolean(finalizeError);
        const blockMessage =
          finalizeError ||
          'You have not filled any data in any category for this period, so it cannot be finalized. Please add at least 1 entry first.';

        return (
          <div
            className="modal-backdrop"
            onClick={() => !submittingFinalize && setShowFinalizeModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10001,
              padding: '16px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="finalize-modal-card"
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '430px',
                backgroundColor: '#ffffff',
                padding: '24px',
                borderRadius: '18px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.22), 0 0 1px 1px rgba(0,0,0,0.06)',
                boxSizing: 'border-box',
                animation: 'profilePopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              {/* Icon Badge */}
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '50%',
                  backgroundColor: isBlocked ? '#fef3c7' : '#ecfdf5',
                  border: isBlocked ? '1px solid #fde68a' : '1px solid #a7f3d0',
                  color: isBlocked ? '#d97706' : '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '16px',
                }}
              >
                {isBlocked ? (
                  <IconAlertTriangle size={28} strokeWidth={2.4} />
                ) : (
                  <IconCheck size={28} strokeWidth={2.4} />
                )}
              </div>

              {/* Title */}
              <h3
                style={{
                  margin: '0 0 10px 0',
                  color: '#0f172a',
                  fontSize: '1.25rem',
                  fontWeight: '700',
                }}
              >
                {isBlocked ? 'Cannot Finalize Submissions' : 'Finalize Submissions'}
              </h3>

              {/* Message */}
              <p
                style={{
                  margin: '0 0 24px 0',
                  color: isBlocked ? '#92400e' : '#1e293b',
                  fontSize: '0.94rem',
                  fontWeight: '500',
                  lineHeight: '1.55',
                  padding: '0 8px',
                }}
              >
                {isBlocked ? (
                  blockMessage
                ) : (
                  <>
                    Please check your department entries in <strong style={{ color: '#0f172a', fontWeight: '700' }}>Preview Newsletter</strong> before finalizing. Once finalized, editing will be closed and entries cannot be modified.
                  </>
                )}
              </p>

              {/* Action Buttons */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '12px',
                  width: '100%',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowFinalizeModal(false)}
                  disabled={submittingFinalize}
                  style={{
                    flex: '1',
                    padding: '10px 18px',
                    borderRadius: '10px',
                    border: '1.5px solid #cbd5e1',
                    backgroundColor: '#f8fafc',
                    color: '#334155',
                    fontSize: '0.9rem',
                    fontWeight: '600',
                    cursor: submittingFinalize ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#f1f5f9';
                    e.currentTarget.style.borderColor = '#94a3b8';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#f8fafc';
                    e.currentTarget.style.borderColor = '#cbd5e1';
                  }}
                >
                  {isBlocked ? 'OK, Got it' : 'Cancel'}
                </button>

                {!isBlocked && (
                  <button
                    type="button"
                    onClick={handleConfirmFinalize}
                    disabled={submittingFinalize}
                    style={{
                      flex: '1',
                      padding: '10px 18px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                      color: '#ffffff',
                      fontSize: '0.9rem',
                      fontWeight: '700',
                      cursor: submittingFinalize ? 'not-allowed' : 'pointer',
                      boxShadow: '0 2px 10px rgba(5, 150, 105, 0.3)',
                      transition: 'all 0.15s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.filter = 'brightness(1.08)';
                      e.currentTarget.style.transform = 'translateY(-1px)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.filter = 'none';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}
                  >
                    {submittingFinalize ? (
                      <>
                        <IconLoader2 size={16} className="animate-spin" />
                        <span>Finalizing...</span>
                      </>
                    ) : (
                      <span>Confirm Finalize</span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Re-open Submissions Confirmation Modal */}
      {showReopenModal && (
        <div
          className="modal-backdrop"
          onClick={() => !submittingReopen && setShowReopenModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="finalize-modal-card"
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '430px',
              backgroundColor: '#ffffff',
              padding: '24px',
              borderRadius: '18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.22), 0 0 1px 1px rgba(0,0,0,0.06)',
              boxSizing: 'border-box',
              animation: 'profilePopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            {/* Amber Rotate Icon Badge */}
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                backgroundColor: '#fef3c7',
                border: '1px solid #fde68a',
                color: '#d97706',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <IconRotateClockwise size={28} strokeWidth={2.2} />
            </div>

            {/* Title */}
            <h3
              style={{
                margin: '0 0 10px 0',
                color: '#0f172a',
                fontSize: '1.25rem',
                fontWeight: '700',
              }}
            >
              Re-open Submissions
            </h3>

            {/* Message */}
            <p
              style={{
                margin: '0 0 24px 0',
                color: '#1e293b',
                fontSize: '0.94rem',
                fontWeight: '500',
                lineHeight: '1.55',
                padding: '0 8px',
              }}
            >
              Are you sure you want to re-open submissions for this period? Entries and photos will be unlocked for contributors to make further edits.
            </p>

            {/* Action Buttons */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                width: '100%',
              }}
            >
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                disabled={submittingReopen}
                style={{
                  flex: '1',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  cursor: submittingReopen ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#f1f5f9';
                  e.currentTarget.style.borderColor = '#94a3b8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmReopen}
                disabled={submittingReopen}
                style={{
                  flex: '1',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  fontWeight: '700',
                  cursor: submittingReopen ? 'not-allowed' : 'pointer',
                  boxShadow: '0 2px 10px rgba(217, 119, 6, 0.3)',
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.filter = 'brightness(1.08)';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.filter = 'none';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                {submittingReopen ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" />
                    <span>Re-opening...</span>
                  </>
                ) : (
                  <span>Confirm Re-open</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Photo & Caption Modal (triggered by "+ Photo" on saved entries) */}
      {addPhotoModal && (
        <div
          className="modal-backdrop"
          onClick={() => !addPhotoModal.uploading && closeAddPhotoModal()}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10002,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '85vh',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              animation: 'profilePopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconCamera size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: '700', color: '#0f172a' }}>
                    Add Photo{addPhotoModal.items.length > 1 ? 's' : ''} &amp; Caption{addPhotoModal.items.length > 1 ? 's' : ''}
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Enter an optional caption before uploading
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !addPhotoModal.uploading && closeAddPhotoModal()}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: addPhotoModal.uploading ? 'not-allowed' : 'pointer',
                  padding: '4px',
                  display: 'flex',
                }}
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Body: Photo cards with caption inputs */}
            <div
              style={{
                padding: '16px 20px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              {addPhotoModal.items.map((item, idx) => (
                <div
                  key={idx}
                  className="photo-item-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <div
                    className="photo-preview-thumb"
                    style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="photo-item-filename"
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        marginBottom: '6px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: '#334155',
                      }}
                      title={item.file.name}
                    >
                      {item.file.name}
                    </div>
                    <input
                      type="text"
                      className="photo-caption-input"
                      value={item.caption}
                      disabled={addPhotoModal.uploading}
                      placeholder="Enter photo caption / title (optional)..."
                      onChange={(e) => {
                        const val = e.target.value;
                        setAddPhotoModal((prev) => {
                          if (!prev) return prev;
                          const nextItems = prev.items.map((it, i) =>
                            i === idx ? { ...it, caption: val } : it
                          );
                          return { ...prev, items: nextItems };
                        });
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={addPhotoModal.uploading}
                    onClick={() => {
                      try {
                        URL.revokeObjectURL(item.previewUrl);
                      } catch {
                        // ignore
                      }
                      setAddPhotoModal((prev) => {
                        if (!prev) return null;
                        const remaining = prev.items.filter((_, i) => i !== idx);
                        return remaining.length > 0 ? { ...prev, items: remaining } : null;
                      });
                    }}
                    title="Remove photo"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#94a3b8',
                      cursor: addPhotoModal.uploading ? 'not-allowed' : 'pointer',
                      padding: '4px',
                      display: 'flex',
                    }}
                  >
                    <IconX size={16} />
                  </button>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
              }}
            >
              <button
                type="button"
                onClick={closeAddPhotoModal}
                disabled={addPhotoModal.uploading}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  cursor: addPhotoModal.uploading ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmAddPhotos}
                disabled={addPhotoModal.uploading}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  fontSize: '0.86rem',
                  fontWeight: '600',
                  cursor: addPhotoModal.uploading ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  opacity: addPhotoModal.uploading ? 0.75 : 1,
                }}
              >
                {addPhotoModal.uploading ? (
                  <>
                    <IconLoader2 size={15} className="animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <IconUpload size={15} />
                    <span>Upload Photo{addPhotoModal.items.length > 1 ? 's' : ''}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Categories;
