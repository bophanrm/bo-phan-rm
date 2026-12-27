'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lightbulb,
  Plus,
  Pencil,
  Trash2,
  Wrench,
  Upload,
  Download,
  Filter,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  MapPin,
  Map as MapIcon,
  Camera,
  Crosshair,
  ExternalLink,
  Layers,
  LayoutGrid,
  Navigation,
  Loader2,
  Info,
} from 'lucide-react';
import type {
  Asset,
  AssetRepairLog,
  LightingLampFace,
  LightingLampLayoutMode,
  LightingLampPhotoPin,
  LightingLampStatus,
  LightingLampType,
  LightingPole,
  User,
} from '@/types';
import {
  GOLF_LIGHTING_DEFAULT_HOLES,
  LAMP_TYPE_META,
  buildSharedPolePresetFaces,
  computeFaceLampCount,
  computeTotalLampsFromFaces,
  formatFaceLayoutSummary,
  getFaceTierCols,
  getGolfCourseMapByKey,
  getGolfCourseMaps,
  getLampDisplayLabel,
  getPoleHoleLabel,
  normalizeAssetCode,
  normalizeLampFaces,
  poleMatchesHoleFilter,
  summarizeLightingCourse,
  syncPoleLampStatuses,
  syncPoleLampTypes,
  type SharedPoleRelation,
} from '@/utils/assetHelper';
import {
  detectHoleFromMasterPin,
  holePinToMasterPin,
  resolvePolePinForView,
  syncPolePinsFromMapClick,
} from '@/utils/golfMapSync';
import {
  downloadLightingPolesExcelTemplate,
  parseLightingPolesExcelImport,
} from '@/utils/assetExportHelper';
import { compressImage } from '@/lib/imageCompression';
import { LampDetailModal } from './LampDetailModal';

interface LightingPoleMapProps {
  asset: Asset;
  repairLogs: AssetRepairLog[];
  staffUsers: User[];
  selectedPoleId: string | null;
  onSelectPoleFilter: (poleId: string | null) => void;
  onUpdatePoles: (nextPoles: LightingPole[]) => void | Promise<void>;
  onOpenLogRepairForPole: (pole: LightingPole, brokenLampNumbers: number[]) => void;
  onSaveRepairLog: (
    data: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextLampStatus?: LightingLampStatus;
      nextLampType?: LightingLampType;
    }
  ) => Promise<AssetRepairLog | null>;
  onDeleteRepairLog: (logId: string) => void;
  onPreviewPhoto?: (url: string) => void;
}

const ZONE_OPTIONS = [
  'Tee-box',
  'Fairway Trái',
  'Fairway Phải',
  'Giữa 2 Fairway',
  'Giữa Green & Tee',
  'Giữa Green & Fairway',
  'Green',
  'Bunker / Hồ',
  'Đường xe buggy',
  'Khu chung',
];

const SHARED_ZONE_OPTIONS: Array<{
  zone: string;
  relation: SharedPoleRelation;
  shortLabel: string;
}> = [
  { zone: 'Giữa 2 Fairway', relation: 'FAIRWAY_FAIRWAY', shortLabel: 'Giữa 2 Fairway' },
  { zone: 'Giữa Green & Tee', relation: 'GREEN_TEE', shortLabel: 'Giữa Green & Tee' },
  { zone: 'Giữa Green & Fairway', relation: 'GREEN_FAIRWAY', shortLabel: 'Giữa Green & Fairway' },
];

function lampButtonStyle(st: LightingLampStatus): string {
  if (st === 'BROKEN') {
    return 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700';
  }
  if (st === 'DIM') {
    return 'bg-amber-500 text-white border-amber-600 hover:bg-amber-600';
  }
  return 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100';
}

function getPoleIssueCounts(pole: LightingPole) {
  const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
  const types = syncPoleLampTypes(pole.lampCount, pole.lampTypes, pole.lampSpecs);
  const broken: number[] = [];
  const dim: number[] = [];
  let ledCount = 0;
  let halogenCount = 0;
  statuses.forEach((st, idx) => {
    if (st === 'BROKEN') broken.push(idx + 1);
    else if (st === 'DIM') dim.push(idx + 1);
    if (types[idx] === 'HALOGEN') halogenCount++;
    else ledCount++;
  });
  return {
    statuses,
    types,
    broken,
    dim,
    ledCount,
    halogenCount,
    okCount: statuses.length - broken.length - dim.length,
    issueLamps: [...broken, ...dim].sort((a, b) => a - b),
  };
}

export function LightingPoleMap({
  asset,
  repairLogs,
  staffUsers,
  selectedPoleId,
  onSelectPoleFilter,
  onUpdatePoles,
  onOpenLogRepairForPole,
  onSaveRepairLog,
  onDeleteRepairLog,
  onPreviewPhoto,
}: LightingPoleMapProps) {
  const poles = asset.lightingPoles || [];
  const summary = useMemo(() => summarizeLightingCourse(poles), [poles]);
  const detectedCourseMaps = useMemo(
    () => getGolfCourseMaps(asset.code, asset.name, asset.location),
    [asset.code, asset.name, asset.location]
  );
  const [manualCourseKey, setManualCourseKey] = useState<'PALM' | 'DESERT' | 'LOTUS' | null>(null);
  const courseMaps = useMemo(() => {
    if (manualCourseKey) return getGolfCourseMapByKey(manualCourseKey);
    return detectedCourseMaps || getGolfCourseMapByKey('PALM');
  }, [detectedCourseMaps, manualCourseKey]);

  // Modal chi tiết từng bóng (Tình trạng sáng + Điền sửa chữa + Lịch sử riêng của bóng)
  const [activeLampTarget, setActiveLampTarget] = useState<{ poleId: string; lampNo: number } | null>(
    null
  );

  // Đếm số lần sửa chữa theo từng bóng để hiện chấm đánh dấu tinh tế
  const lampRepairCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of repairLogs) {
      if (!log.lampNumbers || log.lampNumbers.length === 0) continue;
      const pole = poles.find(
        (p) =>
          p.id === log.poleId ||
          (log.poleCode && normalizeAssetCode(p.code) === normalizeAssetCode(log.poleCode))
      );
      if (!pole) continue;
      for (const n of log.lampNumbers) {
        const key = `${pole.id}:${n}`;
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [repairLogs, poles]);

  const activeLampPole = useMemo(
    () => (activeLampTarget ? poles.find((p) => p.id === activeLampTarget.poleId) || null : null),
    [poles, activeLampTarget]
  );

  // Hole tabs: default 7, 8, 9 + any extra hole already used in poles
  const availableHoles = useMemo(() => {
    const set = new Set<number>(GOLF_LIGHTING_DEFAULT_HOLES);
    for (const p of poles) {
      if (Number.isFinite(p.holeNumber)) set.add(p.holeNumber);
      for (const sh of p.sharedHoleNumbers || []) {
        if (Number.isFinite(sh) && sh > 0) set.add(sh);
      }
    }
    return Array.from(set).sort((a, b) => {
      if (a === 0) return 1;
      if (b === 0) return -1;
      return a - b;
    });
  }, [poles]);

  const [holeFilter, setHoleFilter] = useState<number | 'ALL'>('ALL');
  const [onlyIssues, setOnlyIssues] = useState(false);

  // Interactive Course/Hole Map states
  const [showMapPanel, setShowMapPanel] = useState(true);
  const [mapView, setMapView] = useState<'COURSE' | 7 | 8 | 9>('COURSE');
  const [pinningPoleId, setPinningPoleId] = useState<string | null>(null);
  const [addByMapClick, setAddByMapClick] = useState(false);
  const mapImgRef = useRef<HTMLImageElement>(null);
  const mapPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setManualCourseKey(null);
    setPinningPoleId(null);
    setAddByMapClick(false);
  }, [asset.id]);

  const startPinningPoleOnMap = (poleId: string) => {
    setShowMapPanel(true);
    setAddByMapClick(false);
    setPinningPoleId(poleId);
    setTimeout(() => {
      mapPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  // Photo-pin editing state on individual pole card
  const [photoPinEditPoleId, setPhotoPinEditPoleId] = useState<string | null>(null);
  const [activePhotoLampNo, setActivePhotoLampNo] = useState<number>(1);

  // Add/Edit Pole Modal state
  const [poleModalOpen, setPoleModalOpen] = useState(false);
  const [editingPole, setEditingPole] = useState<LightingPole | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formHole, setFormHole] = useState<number>(7);
  const [formSharedHoles, setFormSharedHoles] = useState<number[]>([]);
  const [formZone, setFormZone] = useState('Fairway Trái');
  const [formLandmark, setFormLandmark] = useState('');
  const [formLampCount, setFormLampCount] = useState<number>(6);
  const [formLampTypes, setFormLampTypes] = useState<LightingLampType[]>(
    Array.from({ length: 6 }, () => 'LED')
  );
  const [formLampSpecs, setFormLampSpecs] = useState('LED / Halogen 1000W');
  const [formCabinet, setFormCabinet] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formLayoutMode, setFormLayoutMode] = useState<LightingLampLayoutMode>('MATRIX');
  const [formFaces, setFormFaces] = useState<LightingLampFace[]>([
    { id: 'face-1', label: 'Mặt chính', rows: 2, cols: 3 },
  ]);
  const [formHeadPhotoUrl, setFormHeadPhotoUrl] = useState<string | undefined>(undefined);
  const [formPhotoPins, setFormPhotoPins] = useState<LightingLampPhotoPin[]>([]);
  const [formCourseMapPin, setFormCourseMapPin] = useState<{ x: number; y: number } | undefined>(
    undefined
  );
  const [formHoleMapPin, setFormHoleMapPin] = useState<{ x: number; y: number } | undefined>(
    undefined
  );
  const [formHoleMapPins, setFormHoleMapPins] = useState<
    Record<number, { x: number; y: number }> | undefined
  >(undefined);
  const [suggestedNearbyHole, setSuggestedNearbyHole] = useState<number | null>(null);
  const [formGpsLat, setFormGpsLat] = useState<string>('');
  const [formGpsLng, setFormGpsLng] = useState<string>('');
  const [uploadingHeadPhoto, setUploadingHeadPhoto] = useState(false);
  const [gettingGps, setGettingGps] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const visiblePoles = useMemo(() => {
    return poles
      .filter((p) => {
        if (holeFilter !== 'ALL' && !poleMatchesHoleFilter(p, holeFilter)) return false;
        if (onlyIssues) {
          const { issueLamps } = getPoleIssueCounts(p);
          if (issueLamps.length === 0) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.holeNumber !== b.holeNumber) return a.holeNumber - b.holeNumber;
        return a.code.localeCompare(b.code, 'vi');
      });
  }, [poles, holeFilter, onlyIssues]);

  const polesGroupedByHole = useMemo(() => {
    const groups = new Map<number, LightingPole[]>();
    for (const p of visiblePoles) {
      const h = Number.isFinite(p.holeNumber) ? p.holeNumber : 0;
      if (!groups.has(h)) groups.set(h, []);
      groups.get(h)!.push(p);
    }
    return Array.from(groups.entries()).sort((a, b) => {
      if (a[0] === 0) return 1;
      if (b[0] === 0) return -1;
      return a[0] - b[0];
    });
  }, [visiblePoles]);

  const activeMapUrl = useMemo(() => {
    if (!courseMaps) return null;
    if (mapView === 'COURSE') return courseMaps.courseMapUrl;
    return courseMaps.holeMaps[mapView] || courseMaps.courseMapUrl;
  }, [courseMaps, mapView]);

  // Poles shown on current map view
  const mapCandidatePoles = useMemo(() => {
    if (mapView === 'COURSE') return poles;
    return poles.filter((p) => poleMatchesHoleFilter(p, mapView));
  }, [poles, mapView]);

  const pinnedMapPoles = useMemo(() => {
    return mapCandidatePoles.filter((p) =>
      Boolean(resolvePolePinForView(p, courseMaps.courseKey, mapView))
    );
  }, [mapCandidatePoles, courseMaps.courseKey, mapView]);

  const unpinnedMapPoles = useMemo(() => {
    return mapCandidatePoles.filter((p) =>
      !resolvePolePinForView(p, courseMaps.courseKey, mapView)
    );
  }, [mapCandidatePoles, courseMaps.courseKey, mapView]);

  const selectedPoleObj = useMemo(
    () => (selectedPoleId ? poles.find((p) => p.id === selectedPoleId) || null : null),
    [poles, selectedPoleId]
  );

  const openAddPoleModal = (
    defaultHole = 7,
    prefillPins?: {
      courseMapPin?: { x: number; y: number };
      holeMapPin?: { x: number; y: number };
      holeMapPins?: Record<number, { x: number; y: number }>;
      nearbyHole?: number | null;
    }
  ) => {
    const prefix = courseMaps?.prefix || asset.code.slice(0, 1).toUpperCase() || 'T';
    const existingInHole = poles.filter((p) => p.holeNumber === defaultHole).length;
    setEditingPole(null);
    setFormHole(defaultHole);
    setFormSharedHoles([]);
    setFormCode(`${prefix}${defaultHole}-${existingInHole + 1}`);
    setFormZone(existingInHole === 0 ? 'Tee-box' : existingInHole === 1 ? 'Fairway Trái' : 'Green');
    setFormLandmark('');
    setFormLampSpecs('LED 1000W');
    setFormCabinet(defaultHole > 0 ? `Tủ Hố ${defaultHole}` : 'Tủ khu chung');
    setFormNote('');
    setFormLayoutMode('MATRIX');
    setFormFaces([{ id: 'face-1', label: `Mặt hướng Hố ${defaultHole}`, rows: 2, cols: 3 }]);
    setFormLampCount(6);
    setFormLampTypes(Array.from({ length: 6 }, () => 'LED'));
    setFormHeadPhotoUrl(undefined);
    setFormPhotoPins([]);
    setFormCourseMapPin(prefillPins?.courseMapPin);
    setFormHoleMapPin(prefillPins?.holeMapPin);
    setFormHoleMapPins(prefillPins?.holeMapPins);
    setSuggestedNearbyHole(prefillPins?.nearbyHole ?? null);
    setFormGpsLat('');
    setFormGpsLng('');
    setFormError(null);
    setPoleModalOpen(true);
  };

  const openEditPoleModal = (pole: LightingPole) => {
    setEditingPole(pole);
    setFormHole(pole.holeNumber);
    setFormSharedHoles(pole.sharedHoleNumbers || []);
    setFormCode(pole.code);
    setFormZone(pole.zone || 'Fairway Trái');
    setFormLandmark(pole.landmark || '');
    setFormLampCount(pole.lampCount);
    setFormLampTypes(syncPoleLampTypes(pole.lampCount, pole.lampTypes, pole.lampSpecs));
    setFormLampSpecs(pole.lampSpecs || '');
    setFormCabinet(pole.cabinetName || '');
    setFormNote(pole.note || '');
    const mode: LightingLampLayoutMode = pole.lampLayoutMode || (pole.lampFaces?.length ? 'MATRIX' : 'GRID');
    setFormLayoutMode(mode);
    setFormFaces(
      pole.lampFaces && pole.lampFaces.length > 0
        ? normalizeLampFaces(pole.lampFaces)
        : [
            {
              id: 'face-1',
              label: pole.holeNumber > 0 ? `Mặt hướng Hố ${pole.holeNumber}` : 'Mặt chính',
              rows: Math.min(3, Math.max(1, Math.ceil(pole.lampCount / 4))),
              cols: Math.min(6, Math.max(1, Math.ceil(pole.lampCount / Math.min(3, Math.max(1, Math.ceil(pole.lampCount / 4)))))),
            },
          ]
    );
    setFormHeadPhotoUrl(pole.headPhotoUrl);
    setFormPhotoPins(pole.lampPhotoPins || []);
    setFormCourseMapPin(pole.courseMapPin);
    setFormHoleMapPin(pole.holeMapPin);
    setFormHoleMapPins(pole.holeMapPins);
    setSuggestedNearbyHole(null);
    setFormGpsLat(pole.gpsLat !== undefined ? String(pole.gpsLat) : '');
    setFormGpsLng(pole.gpsLng !== undefined ? String(pole.gpsLng) : '');
    setFormError(null);
    setPoleModalOpen(true);
  };

  const openLampDetailModal = (poleId: string, lampNo: number) => {
    setActiveLampTarget({ poleId, lampNo });
  };

  const handleSetSingleLampStatus = (
    poleId: string,
    lampNo: number,
    nextStatus: LightingLampStatus
  ) => {
    const next = poles.map((p) => {
      if (p.id !== poleId) return p;
      const statuses = syncPoleLampStatuses(p.lampCount, p.lampStatuses);
      if (lampNo >= 1 && lampNo <= statuses.length) {
        statuses[lampNo - 1] = nextStatus;
      }
      return { ...p, lampStatuses: statuses };
    });
    onUpdatePoles(next);
  };

  const handleSetSingleLampType = (
    poleId: string,
    lampNo: number,
    nextType: LightingLampType
  ) => {
    const next = poles.map((p) => {
      if (p.id !== poleId) return p;
      const types = syncPoleLampTypes(p.lampCount, p.lampTypes, p.lampSpecs);
      if (lampNo >= 1 && lampNo <= types.length) {
        types[lampNo - 1] = nextType;
      }
      return { ...p, lampTypes: types };
    });
    onUpdatePoles(next);
  };

  const handleSetAllLampsOk = (poleId: string) => {
    const next = poles.map((p) => {
      if (p.id !== poleId) return p;
      return {
        ...p,
        lampStatuses: Array.from({ length: p.lampCount }, () => 'OK' as LightingLampStatus),
      };
    });
    onUpdatePoles(next);
  };

  const handleMapImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinningPoleId && !addByMapClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    const clampedPin = {
      x: Math.max(2, Math.min(98, x)),
      y: Math.max(2, Math.min(98, y)),
    };

    if (pinningPoleId) {
      const next = poles.map((p) => {
        if (p.id !== pinningPoleId) return p;
        return syncPolePinsFromMapClick(p, courseMaps.courseKey, mapView, clampedPin);
      });
      onUpdatePoles(next);
      onSelectPoleFilter(pinningPoleId);
      setPinningPoleId(null);
      return;
    }

    if (addByMapClick) {
      setAddByMapClick(false);
      if (mapView === 'COURSE') {
        const detected = detectHoleFromMasterPin(courseMaps.courseKey, clampedPin);
        const secondaryHole =
          detected.nearbyHoles.find((h) => h !== detected.primaryHole) ?? null;
        openAddPoleModal(detected.primaryHole, {
          courseMapPin: clampedPin,
          holeMapPin: detected.projectedPins[detected.primaryHole],
          holeMapPins: detected.projectedPins as Record<number, { x: number; y: number }>,
          nearbyHole: secondaryHole,
        });
      } else {
        const derivedMaster = holePinToMasterPin(courseMaps.courseKey, mapView, clampedPin);
        openAddPoleModal(mapView, {
          courseMapPin: derivedMaster || undefined,
          holeMapPin: clampedPin,
          holeMapPins: { [mapView]: clampedPin },
          nearbyHole: null,
        });
      }
    }
  };

  const handlePhotoOverlayClick = (pole: LightingPole, e: React.MouseEvent<HTMLDivElement>) => {
    if (photoPinEditPoleId !== pole.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    const clamped = { x: Math.max(3, Math.min(97, x)), y: Math.max(3, Math.min(97, y)) };

    const lampNo = Math.max(1, Math.min(pole.lampCount, activePhotoLampNo));
    const prevPins = pole.lampPhotoPins || [];
    const nextPins = [...prevPins.filter((p) => p.lampNo !== lampNo), { lampNo, ...clamped }].sort(
      (a, b) => a.lampNo - b.lampNo
    );

    const next = poles.map((p) => (p.id === pole.id ? { ...p, lampPhotoPins: nextPins } : p));
    onUpdatePoles(next);
    if (lampNo < pole.lampCount) {
      setActivePhotoLampNo(lampNo + 1);
    }
  };

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFormError('Trình duyệt không hỗ trợ lấy tọa độ GPS.');
      return;
    }
    setGettingGps(true);
    setFormError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormGpsLat(pos.coords.latitude.toFixed(6));
        setFormGpsLng(pos.coords.longitude.toFixed(6));
        setGettingGps(false);
      },
      () => {
        setFormError('Không lấy được GPS. Hãy bật quyền vị trí trên điện thoại và thử lại.');
        setGettingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleHeadPhotoSelect = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setUploadingHeadPhoto(true);
    try {
      const comp = await compressImage(files[0], 1080, 1080, 0.78);
      setFormHeadPhotoUrl(comp.dataUrl);
    } finally {
      setUploadingHeadPhoto(false);
    }
  };

  const handleSavePoleForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeAssetCode(formCode);
    if (!cleanCode) {
      setFormError('Vui lòng nhập Mã trụ đèn (VD: D7/8-F1, P9-G1).');
      return;
    }
    const duplicate = poles.find(
      (p) => normalizeAssetCode(p.code) === cleanCode && p.id !== editingPole?.id
    );
    if (duplicate) {
      setFormError(`Mã trụ "${cleanCode}" đã tồn tại trên sân này.`);
      return;
    }

    const cleanFaces = formLayoutMode === 'MATRIX' ? normalizeLampFaces(formFaces) : undefined;
    const computedCount =
      formLayoutMode === 'MATRIX' && cleanFaces && cleanFaces.length > 0
        ? computeTotalLampsFromFaces(cleanFaces)
        : Math.max(1, Math.min(36, Math.round(formLampCount || 1)));

    if (computedCount > 36) {
      setFormError('Tổng số bóng trên 1 trụ tối đa 36 bóng. Vui lòng điều chỉnh lại số tầng/cột.');
      return;
    }

    const cleanShared = formSharedHoles
      .filter((h) => Number.isFinite(h) && h > 0 && h !== formHole)
      .sort((a, b) => a - b);

    const parsedLat = formGpsLat.trim() ? Number(formGpsLat) : undefined;
    const parsedLng = formGpsLng.trim() ? Number(formGpsLng) : undefined;

    let draftPole: LightingPole = {
      id: editingPole?.id || `pole-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: cleanCode,
      holeNumber: formHole,
      sharedHoleNumbers: cleanShared.length > 0 ? cleanShared : undefined,
      zone: formZone.trim() || 'Fairway',
      landmark: formLandmark.trim() || undefined,
      lampCount: computedCount,
      lampSpecs: formLampSpecs.trim() || undefined,
      cabinetName: formCabinet.trim() || undefined,
      lampStatuses: syncPoleLampStatuses(computedCount, editingPole?.lampStatuses),
      lampTypes: syncPoleLampTypes(computedCount, formLampTypes, formLampSpecs),
      courseMapPin: formCourseMapPin,
      holeMapPin: formHoleMapPin,
      holeMapPins: formHoleMapPins,
      gpsLat: Number.isFinite(parsedLat) ? parsedLat : undefined,
      gpsLng: Number.isFinite(parsedLng) ? parsedLng : undefined,
      lampLayoutMode: formLayoutMode,
      lampFaces: cleanFaces,
      headPhotoUrl: formHeadPhotoUrl,
      lampPhotoPins:
        formPhotoPins.length > 0
          ? formPhotoPins.filter((pin) => pin.lampNo >= 1 && pin.lampNo <= computedCount)
          : undefined,
      note: formNote.trim() || undefined,
    };

    // Đảm bảo tọa độ 2 chiều luôn đồng bộ khi lưu (kể cả khi vừa đổi hố chính/hố chung)
    if (draftPole.courseMapPin) {
      draftPole = syncPolePinsFromMapClick(
        draftPole,
        courseMaps.courseKey,
        'COURSE',
        draftPole.courseMapPin
      );
    } else if (draftPole.holeMapPin && (formHole === 7 || formHole === 8 || formHole === 9)) {
      draftPole = syncPolePinsFromMapClick(
        draftPole,
        courseMaps.courseKey,
        formHole,
        draftPole.holeMapPin
      );
    }

    const newPole: LightingPole = draftPole;

    const next = editingPole
      ? poles.map((p) => (p.id === editingPole.id ? newPole : p))
      : [...poles, newPole];
    onUpdatePoles(next);
    onSelectPoleFilter(newPole.id);
    setPoleModalOpen(false);
  };

  const handleDeletePole = (pole: LightingPole) => {
    if (!confirm(`Xóa trụ đèn "${pole.code}" (${getPoleHoleLabel(pole)}) khỏi sơ đồ?`)) return;
    onUpdatePoles(poles.filter((p) => p.id !== pole.id));
    if (selectedPoleId === pole.id) onSelectPoleFilter(null);
    if (pinningPoleId === pole.id) setPinningPoleId(null);
  };

  // Tạo khung mẫu thực tế cho đúng 3 hố có đèn: Hố 7, Hố 8, Hố 9 (kèm 1 trụ chiếu chung 2 fairway)
  const handleGenerateHoles789Template = () => {
    if (
      poles.length > 0 &&
      !confirm(
        `Sân ${asset.code} đã có ${poles.length} trụ. Tạo thêm khung mẫu cho Hố 7 – 8 – 9 (không ghi đè mã trùng)?`
      )
    ) {
      return;
    }
    const prefix = courseMaps?.prefix || asset.code.slice(0, 1).toUpperCase() || 'T';
    const existingCodes = new Set(poles.map((p) => normalizeAssetCode(p.code)));
    const added: LightingPole[] = [];

    const samples: Array<Omit<LightingPole, 'id' | 'lampStatuses'>> = [
      {
        code: `${prefix}7-T1`,
        holeNumber: 7,
        zone: 'Tee-box',
        landmark: 'Cạnh khu phát bóng Hố 7',
        lampCount: 6,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 7',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt hướng Hố 7', rows: 2, cols: 3 }],
      },
      {
        code: `${prefix}7/8-F1`,
        holeNumber: 7,
        sharedHoleNumbers: [8],
        zone: 'Giữa 2 Fairway',
        landmark: 'Dải cây giữa Fairway Hố 7 & Hố 8',
        lampCount: 12,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 7-8',
        lampLayoutMode: 'MATRIX',
        lampFaces: [
          { id: 'f1', label: 'Mặt chiếu Fairway Hố 7', rows: 2, cols: 3 },
          { id: 'f2', label: 'Mặt chiếu Fairway Hố 8', rows: 2, cols: 3 },
        ],
      },
      {
        code: `${prefix}7/8-GT1`,
        holeNumber: 7,
        sharedHoleNumbers: [8],
        zone: 'Giữa Green & Tee',
        landmark: 'Điểm giao giữa Green Hố 7 & Tee Hố 8',
        lampCount: 12,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 7-8',
        lampLayoutMode: 'MATRIX',
        lampFaces: [
          { id: 'f1', label: 'Mặt chiếu Green Hố 7', rows: 2, cols: 4, tierCols: [4, 3] },
          { id: 'f2', label: 'Mặt chiếu Tee Hố 8', rows: 2, cols: 3, tierCols: [3, 2] },
        ],
      },
      {
        code: `${prefix}7-G1`,
        holeNumber: 7,
        zone: 'Green',
        landmark: 'Gần Green Hố 7',
        lampCount: 8,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 7',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt chiếu Green Hố 7', rows: 2, cols: 4 }],
      },
      {
        code: `${prefix}8-T1`,
        holeNumber: 8,
        zone: 'Tee-box',
        landmark: 'Khu Tee Hố 8',
        lampCount: 6,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 8',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt hướng Hố 8', rows: 2, cols: 3 }],
      },
      {
        code: `${prefix}8-G1`,
        holeNumber: 8,
        zone: 'Green',
        landmark: 'Cạnh Green Hố 8',
        lampCount: 8,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 8',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt chiếu Green Hố 8', rows: 2, cols: 4 }],
      },
      {
        code: `${prefix}9-T1`,
        holeNumber: 9,
        zone: 'Tee-box',
        landmark: 'Khu Tee Hố 9',
        lampCount: 6,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 9',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt hướng Hố 9', rows: 2, cols: 3 }],
      },
      {
        code: `${prefix}9-F1`,
        holeNumber: 9,
        zone: 'Fairway Phải',
        landmark: 'Dọc Fairway Hố 9',
        lampCount: 8,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 9',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt hướng Hố 9', rows: 2, cols: 4 }],
      },
      {
        code: `${prefix}9-G1`,
        holeNumber: 9,
        zone: 'Green',
        landmark: 'Khu Green Hố 9 gần Clubhouse',
        lampCount: 8,
        lampSpecs: 'LED 1000W',
        cabinetName: 'Tủ Hố 9',
        lampLayoutMode: 'MATRIX',
        lampFaces: [{ id: 'f1', label: 'Mặt chiếu Green Hố 9', rows: 2, cols: 4 }],
      },
    ];

    for (const s of samples) {
      const code = normalizeAssetCode(s.code);
      if (existingCodes.has(code)) continue;
      added.push({
        ...s,
        id: `pole-${Date.now()}-${code}-${Math.random().toString(36).slice(2, 4)}`,
        lampStatuses: Array.from({ length: s.lampCount }, () => 'OK'),
      });
    }

    if (added.length > 0) {
      onUpdatePoles([...poles, ...added]);
      setImportNotice(
        `Đã tạo khung mẫu ${added.length} trụ cho Hố 7 – 8 – 9. Hãy bấm "Ghim lên bản đồ" trên từng trụ để chấm vị trí thực tế!`
      );
    }
  };

  const handleImportPolesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { poles: imported, warnings } = await parseLightingPolesExcelImport(file);
      if (imported.length === 0) {
        setImportNotice(warnings[0] || 'Không đọc được trụ đèn nào từ file.');
        return;
      }
      const map = new Map<string, LightingPole>();
      poles.forEach((p) => map.set(normalizeAssetCode(p.code), p));
      imported.forEach((p) => {
        const key = normalizeAssetCode(p.code);
        const prev = map.get(key);
        map.set(key, {
          ...prev,
          ...p,
          id: prev?.id || p.id,
          lampStatuses: syncPoleLampStatuses(p.lampCount, prev?.lampStatuses),
        });
      });
      onUpdatePoles(Array.from(map.values()));
      setImportNotice(
        `Đã nhập ${imported.length} trụ đèn từ Excel.${warnings.length ? ` (${warnings.length} dòng cảnh báo)` : ''}`
      );
    } catch (err: any) {
      setImportNotice(`Lỗi đọc file Excel: ${err?.message || 'Không hợp lệ'}`);
    }
  };

  // Render the interactive lamp layout inside any pole card (Matrix / Photo / Grid)
  const renderPoleLampDiagram = (pole: LightingPole) => {
    const { statuses, types } = getPoleIssueCounts(pole);
    const mode: LightingLampLayoutMode =
      pole.lampLayoutMode || (pole.lampFaces && pole.lampFaces.length > 0 ? 'MATRIX' : 'GRID');

    // MODE A: MATRIX (Tầng x Cột, 1 hoặc 2 mặt chiếu)
    if (mode === 'MATRIX' && pole.lampFaces && pole.lampFaces.length > 0) {
      const faces = normalizeLampFaces(pole.lampFaces);
      let cursor = 0;

      return (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Đứng dưới đất đối diện mặt đèn: đọc <strong>Tầng trên → dưới</strong>,{' '}
              <strong>Trái → Phải</strong>. Nhấn vào từng bóng để điền sửa chữa, xem lịch sử &amp; cập nhật tình trạng sáng.
            </span>
          </div>

          <div
            className={`grid gap-2.5 ${
              faces.length > 1 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {faces.map((face, fi) => {
              const faceStart = cursor;
              const tierCounts = getFaceTierCols(face);
              cursor += computeFaceLampCount(face);
              const facePrefix = faces.length > 1 ? String.fromCharCode(65 + fi) : 'T';
              let tierOffset = 0;

              return (
                <div
                  key={face.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-extrabold text-slate-800">{face.label}</span>
                    <span className="text-slate-500 font-medium tabular-nums shrink-0">
                      {formatFaceLayoutSummary(face)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {tierCounts.map((colCount, rIdx) => {
                      const currentTierOffset = tierOffset;
                      tierOffset += colCount;
                      return (
                        <div key={rIdx} className="flex items-center gap-1.5">
                          <span className="w-10 text-[10px] font-bold text-slate-500 shrink-0 tabular-nums">
                            Tầng {rIdx + 1}
                          </span>
                          <div className="flex flex-wrap gap-1.5 flex-1">
                            {Array.from({ length: colCount }, (_, cIdx) => {
                              const lampIndex = faceStart + currentTierOffset + cIdx;
                              const lampNo = lampIndex + 1;
                              const st = statuses[lampIndex] || 'OK';
                              const lt = types[lampIndex] || 'LED';
                              const shortCode = `${facePrefix}${rIdx + 1}-${cIdx + 1}`;
                              const repCnt = lampRepairCounts.get(`${pole.id}:${lampNo}`) || 0;
                              return (
                                <button
                                  key={lampNo}
                                  type="button"
                                  onClick={() => openLampDetailModal(pole.id, lampNo)}
                                  title={`${getLampDisplayLabel(pole, lampNo)} — ${LAMP_TYPE_META[lt].label} (${LAMP_TYPE_META[lt].detail})${repCnt > 0 ? ` · ${repCnt} lần sửa` : ''} — Nhấn để mở bảng chi tiết`}
                                  className={`relative min-w-[46px] sm:min-w-[52px] min-h-[42px] px-1.5 sm:px-2 py-1 rounded-lg border text-[11px] font-extrabold tabular-nums transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${lampButtonStyle(st)}`}
                                >
                                  <span>{shortCode}</span>
                                  <span
                                    className={`text-[9px] font-black tracking-tight mt-0.5 ${
                                      st === 'OK'
                                        ? lt === 'HALOGEN'
                                          ? 'text-orange-700'
                                          : 'text-sky-700'
                                        : 'text-white/90'
                                    }`}
                                  >
                                    {LAMP_TYPE_META[lt].shortLabel}
                                  </span>
                                  {repCnt > 0 && (
                                    <span
                                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-slate-900 border border-white"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // MODE B: PHOTO (Ảnh chụp Zoom đầu trụ từ dưới đất + Chấm điểm bóng)
    if (mode === 'PHOTO' && pole.headPhotoUrl) {
      const isEditingPins = photoPinEditPoleId === pole.id;
      const pins = pole.lampPhotoPins || [];

      return (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-600">
              {isEditingPins ? (
                <strong className="text-emerald-700">
                  Chế độ đánh dấu: Chạm lên ảnh để gắn vị trí Bóng #{activePhotoLampNo}
                </strong>
              ) : (
                'Nhấn trực tiếp vào từng bóng trên ảnh đầu trụ để xem lịch sử, cập nhật tình trạng sáng & ghi sửa chữa.'
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                if (isEditingPins) {
                  setPhotoPinEditPoleId(null);
                } else {
                  setPhotoPinEditPoleId(pole.id);
                  const firstUnpinned =
                    Array.from({ length: pole.lampCount }, (_, i) => i + 1).find(
                      (n) => !pins.some((pin) => pin.lampNo === n)
                    ) || 1;
                  setActivePhotoLampNo(firstUnpinned);
                }
              }}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                isEditingPins
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isEditingPins ? 'Xong chấm bóng' : 'Chỉnh vị trí bóng trên ảnh'}
            </button>
          </div>

          {isEditingPins && (
            <div className="flex flex-wrap items-center gap-1 p-2 rounded-lg bg-emerald-50 border border-emerald-200">
              <span className="text-[11px] font-bold text-emerald-900 mr-1">Chọn số bóng để chấm:</span>
              {Array.from({ length: pole.lampCount }, (_, i) => i + 1).map((n) => {
                const pinned = pins.some((pin) => pin.lampNo === n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setActivePhotoLampNo(n)}
                    className={`min-w-[30px] h-[28px] px-1.5 rounded-md text-[11px] font-extrabold border cursor-pointer ${
                      activePhotoLampNo === n
                        ? 'bg-slate-900 text-white border-slate-900'
                        : pinned
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    #{n}
                  </button>
                );
              })}
            </div>
          )}

          <div
            onClick={(e) => handlePhotoOverlayClick(pole, e)}
            className={`relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950 select-none ${
              isEditingPins ? 'cursor-crosshair ring-2 ring-emerald-500' : ''
            }`}
          >
            <img
              src={pole.headPhotoUrl}
              alt={`Ảnh đầu trụ ${pole.code}`}
              className="w-full max-h-72 object-contain mx-auto block"
              draggable={false}
            />
            {pins.map((pin) => {
              const st = statuses[pin.lampNo - 1] || 'OK';
              return (
                <button
                  key={pin.lampNo}
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (isEditingPins) {
                      setActivePhotoLampNo(pin.lampNo);
                    } else {
                      openLampDetailModal(pole.id, pin.lampNo);
                    }
                  }}
                  style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                  title={`Bóng #${pin.lampNo} — Nhấn để xem lịch sử, tình trạng sáng & ghi sửa chữa`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white text-[11px] font-black shadow-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                    st === 'BROKEN'
                      ? 'bg-rose-600 text-white'
                      : st === 'DIM'
                        ? 'bg-amber-500 text-white'
                        : 'bg-emerald-600 text-white'
                  }`}
                >
                  {pin.lampNo}
                </button>
              );
            })}
          </div>

          {/* Fallback quick buttons for lamps */}
          <div className="flex flex-wrap gap-1.5">
            {statuses.map((st, idx) => {
              const lampNo = idx + 1;
              const lt = types[idx] || 'LED';
              const repCnt = lampRepairCounts.get(`${pole.id}:${lampNo}`) || 0;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => openLampDetailModal(pole.id, lampNo)}
                  title={`Bóng #${lampNo} — ${LAMP_TYPE_META[lt].label}${repCnt > 0 ? ` (${repCnt} lần sửa)` : ''} — Nhấn để xem lịch sử & ghi sửa chữa`}
                  className={`relative min-w-[44px] min-h-[40px] px-2 py-1 rounded-lg border text-[11px] font-extrabold tabular-nums cursor-pointer flex flex-col items-center justify-center leading-tight ${lampButtonStyle(st)}`}
                >
                  <span>#{lampNo}</span>
                  <span
                    className={`text-[9px] font-black mt-0.5 ${
                      st === 'OK'
                        ? lt === 'HALOGEN'
                          ? 'text-orange-700'
                          : 'text-sky-700'
                        : 'text-white/90'
                    }`}
                  >
                    {LAMP_TYPE_META[lt].shortLabel}
                  </span>
                  {repCnt > 0 && (
                    <span
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-slate-900 border border-white"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // MODE C: SIMPLE GRID (#1..#N)
    return (
      <div className="space-y-1.5">
        <p className="text-[11px] text-slate-500">
          Nhấn vào từng bóng để mở bảng điền thông tin sửa chữa, xem lịch sử &amp; cập nhật tình trạng sáng / loại đèn.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((st, idx) => {
            const lampNo = idx + 1;
            const lt = types[idx] || 'LED';
            const repCnt = lampRepairCounts.get(`${pole.id}:${lampNo}`) || 0;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => openLampDetailModal(pole.id, lampNo)}
                title={`Bóng #${lampNo} — ${LAMP_TYPE_META[lt].label} (${LAMP_TYPE_META[lt].detail})${repCnt > 0 ? ` · ${repCnt} lần sửa` : ''} — Nhấn để mở bảng chi tiết`}
                className={`relative min-w-[46px] min-h-[42px] px-2 py-1 rounded-lg border text-xs font-extrabold tabular-nums transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${lampButtonStyle(st)}`}
              >
                <span>#{lampNo}</span>
                <span
                  className={`text-[9px] font-black mt-0.5 ${
                    st === 'OK'
                      ? lt === 'HALOGEN'
                        ? 'text-orange-700'
                        : 'text-sky-700'
                      : 'text-white/90'
                  }`}
                >
                  {LAMP_TYPE_META[lt].shortLabel}
                </span>
                {repCnt > 0 && (
                  <span
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-slate-900 border border-white"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 space-y-4 overflow-hidden">
      {/* Header tổng quan + Nút thao tác */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
              Sơ Đồ Trụ Đèn &amp; Vị Trí Bóng — {asset.name}
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold">
              Hố 7 – 8 – 9
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Quản lý số lượng bóng, vị trí trụ trên sơ đồ sân Sông Bé và sơ đồ giàn đèn đọc từ dưới đất.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={() => openAddPoleModal(holeFilter === 'ALL' ? 7 : holeFilter)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Thêm trụ</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateHoles789Template}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            title="Tạo nhanh khung mẫu trụ đèn cho Hố 7, 8, 9 (có sẵn 1 trụ giữa 2 fairway mẫu)"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">Khung mẫu Hố 7–9</span>
          </button>
          <div className="col-span-2 sm:col-span-1 grid grid-cols-2 sm:inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <label className="min-h-[34px] px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Nhập Excel</span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleImportPolesFile}
              />
            </label>
            <span className="hidden sm:block w-px h-4 bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => downloadLightingPolesExcelTemplate(asset.code)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
              title="Tải file Excel mẫu nhập danh sách trụ đèn"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Tải mẫu</span>
            </button>
          </div>
        </div>
      </div>

      {importNotice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {importNotice}
          </span>
          <button
            type="button"
            aria-label="Đóng"
            onClick={() => setImportNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Chỉ số tổng quan Sân đèn */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-slate-500">Tổng số trụ đèn</span>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
            {summary.totalPoles}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-slate-500">Tổng số bóng lắp đặt</span>
          <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
            {summary.totalLamps}
          </p>
          {summary.totalLamps > 0 && (
            <p className="text-[11px] font-bold tabular-nums mt-0.5">
              <span className="text-sky-700">{summary.ledLamps} LED</span>
              <span className="text-slate-400 mx-1">·</span>
              <span className="text-orange-700">{summary.halogenLamps} Halogen</span>
            </p>
          )}
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-emerald-800">Đang sáng tốt</span>
          <p className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
            {summary.okLamps}
            {summary.totalLamps > 0 && (
              <span className="text-xs font-bold text-emerald-700 ml-1.5">
                ({Math.round((summary.okLamps / summary.totalLamps) * 100)}%)
              </span>
            )}
          </p>
        </div>
        <div
          className={`rounded-xl border px-3.5 py-2.5 ${
            summary.brokenLamps + summary.dimLamps > 0
              ? 'border-rose-200 bg-rose-50/60'
              : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <span
            className={`text-[11px] font-semibold ${
              summary.brokenLamps + summary.dimLamps > 0 ? 'text-rose-800' : 'text-slate-500'
            }`}
          >
            Bóng hư / Chập chờn
          </span>
          <p
            className={`text-lg font-extrabold tabular-nums mt-0.5 ${
              summary.brokenLamps + summary.dimLamps > 0 ? 'text-rose-900' : 'text-slate-900'
            }`}
          >
            {summary.brokenLamps}
            {summary.dimLamps > 0 && (
              <span className="text-xs font-bold text-amber-700 ml-1">
                (+{summary.dimLamps} mờ)
              </span>
            )}
          </p>
        </div>
      </div>

      {/* ==================== BẢN ĐỒ VỊ TRÍ TRỤ ĐÈN SÔNG BÉ (SCORECARD OFFICIAL) ==================== */}
      {courseMaps && activeMapUrl && (
        <div
          ref={mapPanelRef}
          className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
        >
          <div className="px-3 sm:px-3.5 py-2.5 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <MapIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-xs font-extrabold text-slate-900">
                  Bản đồ định vị trụ đèn ({courseMaps.courseName})
                </span>
                <span
                  className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold"
                  title="Tọa độ chấm trên bản đồ Tổng thể 7–9 tự động đồng bộ sang từng bản đồ Hố 7, Hố 8, Hố 9 và ngược lại"
                >
                  Đồng bộ 2 chiều
                </span>
                {!detectedCourseMaps && (
                  <div className="inline-flex items-center rounded-lg bg-amber-50 p-0.5 border border-amber-200">
                    {(['PALM', 'DESERT', 'LOTUS'] as const).map((ck) => (
                      <button
                        key={ck}
                        type="button"
                        onClick={() => setManualCourseKey(ck)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                          courseMaps.courseKey === ck
                            ? 'bg-amber-600 text-white'
                            : 'text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        {ck === 'PALM' ? 'Palm' : ck === 'DESERT' ? 'Desert' : 'Lotus'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMapView('COURSE');
                    setPinningPoleId(null);
                  }}
                  className={`px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] font-bold text-center cursor-pointer transition-colors truncate ${
                    mapView === 'COURSE'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tổng thể 7–9
                </button>
                {([7, 8, 9] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      setMapView(h);
                      setHoleFilter(h);
                      setPinningPoleId(null);
                    }}
                    className={`px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] font-bold text-center cursor-pointer transition-colors ${
                      mapView === h
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Hố {h}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setShowMapPanel(true);
                  setPinningPoleId(null);
                  setAddByMapClick((v) => !v);
                }}
                className={`flex-1 sm:flex-none min-h-[36px] sm:min-h-[34px] px-3 py-1.5 sm:py-1 rounded-lg border text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs ${
                  addByMapClick
                    ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{addByMapClick ? 'Hủy chấm mới' : 'Chấm vị trí trụ trên bản đồ'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMapPanel((v) => !v)}
                className="min-h-[36px] sm:min-h-[34px] px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer shrink-0"
              >
                {showMapPanel ? 'Thu gọn' : 'Mở bản đồ'}
              </button>
            </div>
          </div>

          {showMapPanel && (
            <div className="p-3 sm:p-4 space-y-3">
              {(pinningPoleId || addByMapClick) && (
                <div className="rounded-lg bg-emerald-600 text-white px-3 py-2 text-xs font-bold flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Crosshair className="w-4 h-4 shrink-0" />
                    {pinningPoleId
                      ? `Chạm trực tiếp vào bản đồ bên dưới để thả ghim cho Trụ ${poles.find((p) => p.id === pinningPoleId)?.code || ''}.`
                      : `Chạm trực tiếp vào vị trí trụ đứng trên bản đồ (${mapView === 'COURSE' ? 'Tổng thể sân' : `Hố ${mapView}`}) để tạo trụ mới.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPinningPoleId(null);
                      setAddByMapClick(false);
                    }}
                    className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[11px] cursor-pointer shrink-0"
                  >
                    Hủy
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                {/* Interactive Map Canvas */}
                <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-2 flex justify-center overflow-hidden">
                  <div
                    onClick={handleMapImageClick}
                    className={`relative inline-block max-w-full overflow-hidden rounded-lg select-none ${
                      pinningPoleId || addByMapClick
                        ? 'cursor-crosshair ring-2 ring-emerald-500'
                        : ''
                    }`}
                  >
                    <img
                      ref={mapImgRef}
                      src={activeMapUrl}
                      alt={`Sơ đồ ${asset.name} ${mapView === 'COURSE' ? 'tổng thể' : `Hố ${mapView}`}`}
                      className="max-h-[480px] w-auto max-w-full rounded-lg block"
                      draggable={false}
                    />

                    {/* Placed Pole Pins */}
                    {pinnedMapPoles.map((pole) => {
                      const pin = resolvePolePinForView(pole, courseMaps.courseKey, mapView);
                      if (!pin) return null;
                      const { broken, dim } = getPoleIssueCounts(pole);
                      const isSelected = selectedPoleId === pole.id;
                      const isMultiDir =
                        (pole.sharedHoleNumbers?.length ?? 0) > 0 ||
                        (pole.lampFaces?.length ?? 0) > 1;
                      const faceSummary =
                        pole.lampFaces && pole.lampFaces.length > 0
                          ? ` · ${pole.lampFaces
                              .map((f) => `${f.label} (${formatFaceLayoutSummary(f)})`)
                              .join(' | ')}`
                          : '';
                      const pinBg =
                        broken.length > 0
                          ? 'bg-rose-600 text-white border-white'
                          : dim.length > 0
                            ? 'bg-amber-500 text-white border-white'
                            : isMultiDir
                              ? 'bg-indigo-600 text-white border-white'
                              : 'bg-emerald-600 text-white border-white';

                      return (
                        <button
                          key={pole.id}
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (pinningPoleId || addByMapClick) return;
                            onSelectPoleFilter(isSelected ? null : pole.id);
                          }}
                          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                          title={`${pole.code} (${getPoleHoleLabel(pole)} · ${pole.zone}) — ${pole.lampCount} bóng${faceSummary}`}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full border-2 font-mono text-[10px] font-black shadow-md flex items-center gap-1 cursor-pointer transition-transform hover:scale-110 whitespace-nowrap ${pinBg} ${
                            isSelected ? 'ring-2 ring-slate-900 scale-110 z-20' : 'z-10'
                          }`}
                        >
                          {isMultiDir && (
                            <span className="text-[9px] leading-none opacity-90" aria-hidden="true">
                              ↔
                            </span>
                          )}
                          <span>{pole.code}</span>
                          {broken.length > 0 && (
                            <span className="px-1 rounded-full bg-white text-rose-700 text-[9px] font-black">
                              -{broken.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Panel: Selected Pole Quick View + Unpinned Poles Queue */}
                <div className="lg:col-span-5 space-y-3">
                  {selectedPoleObj ? (
                    <div className="bg-white rounded-xl border border-emerald-300 p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-extrabold">
                              {selectedPoleObj.code}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                              {getPoleHoleLabel(selectedPoleObj)}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-600">
                              {selectedPoleObj.zone}
                            </span>
                          </div>
                          {selectedPoleObj.landmark && (
                            <p className="text-xs text-slate-600 mt-1 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{selectedPoleObj.landmark}</span>
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectPoleFilter(null)}
                          className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                          title="Bỏ chọn trụ"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setAddByMapClick(false);
                            setPinningPoleId(selectedPoleObj.id);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            {resolvePolePinForView(selectedPoleObj, courseMaps.courseKey, mapView)
                              ? 'Đổi vị trí ghim'
                              : 'Ghim lên bản đồ'}
                          </span>
                        </button>
                        {selectedPoleObj.gpsLat !== undefined &&
                          selectedPoleObj.gpsLng !== undefined && (
                            <a
                              href={`https://www.google.com/maps?q=${selectedPoleObj.gpsLat},${selectedPoleObj.gpsLng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold inline-flex items-center gap-1"
                            >
                              <Navigation className="w-3.5 h-3.5 text-blue-600" />
                              <span>Google Maps</span>
                              <ExternalLink className="w-3 h-3 text-slate-400" />
                            </a>
                          )}
                        <button
                          type="button"
                          onClick={() => openEditPoleModal(selectedPoleObj)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Sửa trụ</span>
                        </button>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        {renderPoleLampDiagram(selectedPoleObj)}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-xl border border-slate-200 p-3.5 text-xs text-slate-600 space-y-1.5">
                      <p className="font-bold text-slate-900">
                        {mapView === 'COURSE'
                          ? 'Bản đồ ghép liền Hố 7 – 8 – 9 (Đồng bộ 2 chiều)'
                          : `Bản đồ chi tiết Hố ${mapView} (Đồng bộ 2 chiều)`}
                      </p>
                      <p className="leading-relaxed">
                        {mapView === 'COURSE'
                          ? 'Chấm trụ trực tiếp trên bản đồ Tổng thể 7–9 — kể cả trụ đứng giữa 2 Fairway hoặc giữa Green & Tee. Hệ thống tự nhận diện hố và đồng bộ ghim sang từng bản đồ Hố 7, 8, 9.'
                          : 'Chấm ghim trên bản đồ phóng to Hố này sẽ tự động đồng bộ vị trí lên bản đồ Tổng thể 7–9 (và các hố chiếu chung nếu có).'}
                      </p>
                    </div>
                  )}

                  {/* Unpinned Poles List */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-slate-800">
                        Trụ chưa ghim trên bản đồ này ({unpinnedMapPoles.length})
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        Đã ghim: {pinnedMapPoles.length}/{mapCandidatePoles.length}
                      </span>
                    </div>

                    {unpinnedMapPoles.length === 0 ? (
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        {mapCandidatePoles.length === 0
                          ? 'Chưa có trụ đèn nào. Bấm "Chấm thêm trụ trên bản đồ" hoặc "Thêm trụ".'
                          : 'Tất cả trụ trong phạm vi này đã được chấm vị trí trên bản đồ.'}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                        {unpinnedMapPoles.map((p) => {
                          const isPinning = pinningPoleId === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setAddByMapClick(false);
                                setPinningPoleId(isPinning ? null : p.id);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                isPinning
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              <MapPin className="w-3 h-3" />
                              <span className="font-mono">{p.code}</span>
                              <span className="opacity-75">({getPoleHoleLabel(p)})</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chú thích màu bóng + Bộ lọc Hố 7-8-9 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHoleFilter('ALL')}
            className={`min-h-[34px] px-3 py-1 rounded-lg border font-bold cursor-pointer transition-colors ${
              holeFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Tất cả ({poles.length})
          </button>
          {availableHoles.map((h) => {
            const countInHole = poles.filter((p) => poleMatchesHoleFilter(p, h)).length;
            const hasBrokenInHole = poles
              .filter((p) => poleMatchesHoleFilter(p, h))
              .some((p) => getPoleIssueCounts(p).issueLamps.length > 0);
            const active = holeFilter === h;
            return (
              <button
                key={h}
                type="button"
                onClick={() => {
                  setHoleFilter(h);
                  if (h === 7 || h === 8 || h === 9) setMapView(h);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg border font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : hasBrokenInHole
                      ? 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{h === 0 ? 'Khu chung' : `Hố ${h}`}</span>
                <span className="text-[10px] opacity-80 tabular-nums">({countInHole})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden sm:flex items-center gap-2.5 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-400" />
              Sáng tốt
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-600" />
              Đang hư
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
              Chập chờn
            </span>
          </div>

          <button
            type="button"
            onClick={() => setOnlyIssues((v) => !v)}
            className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              onlyIssues
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Chỉ trụ có bóng hư ({summary.polesWithIssues})</span>
          </button>
        </div>
      </div>

      {/* Danh sách Trụ đèn nhóm theo Hố */}
      {visiblePoles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
            <Lightbulb className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-slate-800">
            {poles.length === 0
              ? `Chưa khai báo trụ đèn nào cho ${asset.name}`
              : 'Không có trụ đèn nào khớp bộ lọc hiện tại.'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm <strong>Chấm thêm trụ trên bản đồ</strong>, <strong>Thêm trụ</strong> hoặc{' '}
            <strong>Khung mẫu Hố 7–9</strong> để bắt đầu quản lý số lượng &amp; vị trí đèn.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {polesGroupedByHole.map(([holeNo, holePoles]) => {
            const holeLampsTotal = holePoles.reduce((s, p) => s + p.lampCount, 0);
            const holeBrokenTotal = holePoles.reduce(
              (s, p) => s + getPoleIssueCounts(p).broken.length,
              0
            );
            return (
              <div key={holeNo} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-xs font-extrabold">
                      {holeNo === 0 ? 'Khu chung' : `Hố ${holeNo}`}
                    </span>
                    <span className="text-xs text-slate-500 font-medium tabular-nums">
                      {holePoles.length} trụ · {holeLampsTotal} bóng
                    </span>
                    {holeBrokenTotal > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{holeBrokenTotal} bóng hư</span>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddPoleModal(holeNo)}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm trụ</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {holePoles.map((pole) => {
                    const { broken, dim, okCount, issueLamps, ledCount, halogenCount } = getPoleIssueCounts(pole);
                    const poleLogsCount = repairLogs.filter(
                      (l) =>
                        l.poleId === pole.id ||
                        normalizeAssetCode(l.poleCode) === normalizeAssetCode(pole.code)
                    ).length;
                    const isFiltered = selectedPoleId === pole.id;
                    const isShared = (pole.sharedHoleNumbers || []).length > 0;
                    const hasMapPin = Boolean(
                      pole.courseMapPin ||
                        pole.holeMapPin ||
                        (pole.holeMapPins && Object.keys(pole.holeMapPins).length > 0)
                    );

                    return (
                      <div
                        key={pole.id}
                        className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                          isFiltered
                            ? 'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30'
                            : broken.length > 0
                              ? 'border-rose-200 bg-white'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        {/* Header Trụ */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-extrabold">
                                {pole.code}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                  isShared
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {isShared ? `Giữa ${getPoleHoleLabel(pole)}` : getPoleHoleLabel(pole)}
                              </span>
                              <span className="text-xs font-bold text-slate-800">{pole.zone}</span>
                              {pole.cabinetName && (
                                <span className="text-[11px] text-slate-500 font-medium">
                                  · {pole.cabinetName}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                              <span className="tabular-nums">
                                <strong className="text-emerald-700">{okCount}</strong>/{pole.lampCount}{' '}
                                bóng sáng
                              </span>
                              {ledCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold tabular-nums text-[10px]">
                                  {ledCount} LED
                                </span>
                              )}
                              {halogenCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-orange-50 border border-orange-200 text-orange-800 font-bold tabular-nums text-[10px]">
                                  {halogenCount} Halogen
                                </span>
                              )}
                              {broken.length > 0 && (
                                <span className="font-bold text-rose-700">
                                  {broken.length} hư
                                </span>
                              )}
                              {dim.length > 0 && (
                                <span className="font-bold text-amber-700">
                                  {dim.length} chập chờn
                                </span>
                              )}
                            </div>

                            {pole.landmark && (
                              <p className="text-[11px] text-slate-600 flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span>{pole.landmark}</span>
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {courseMaps && (
                              <button
                                type="button"
                                onClick={() => startPinningPoleOnMap(pole.id)}
                                className={`min-h-[30px] px-2 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                  hasMapPin
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                                title={hasMapPin ? 'Đổi vị trí ghim trên bản đồ' : 'Ghim trụ lên bản đồ'}
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>{hasMapPin ? 'Đổi ghim' : 'Ghim bản đồ'}</span>
                              </button>
                            )}
                            {pole.gpsLat !== undefined && pole.gpsLng !== undefined && (
                              <a
                                href={`https://www.google.com/maps?q=${pole.gpsLat},${pole.gpsLng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-blue-600 hover:bg-blue-50"
                                title="Mở vị trí chân trụ trên Google Maps"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPoleModal(pole)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors"
                              title="Chỉnh sửa trụ & sơ đồ bóng"
                              aria-label={`Chỉnh sửa trụ ${pole.code}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePole(pole)}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer transition-colors"
                              title="Xóa trụ"
                              aria-label={`Xóa trụ ${pole.code}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Sơ đồ bóng đèn theo chế độ đã cấu hình */}
                        {renderPoleLampDiagram(pole)}

                        {/* Thao tác Trụ (tập trung quản lý đèn & lịch sử sửa — không có nút giao việc xe nâng) */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => onSelectPoleFilter(isFiltered ? null : pole.id)}
                            className={`text-[11px] font-bold cursor-pointer transition-colors ${
                              isFiltered
                                ? 'text-emerald-700 underline'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {isFiltered
                              ? `Đang lọc lịch sử trụ này (${poleLogsCount})`
                              : `Xem lịch sử trụ (${poleLogsCount})`}
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {issueLamps.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleSetAllLampsOk(pole.id)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                title="Đánh dấu toàn bộ bóng trên trụ đã sáng tốt"
                              >
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Đủ sáng</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenLogRepairForPole(pole, issueLamps)}
                              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Wrench className="w-3 h-3" />
                              <span>
                                Ghi sửa{issueLamps.length > 0 ? ` (${issueLamps.length})` : ''}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== MODAL THÊM / SỬA TRỤ ĐÈN & CẤU HÌNH GIÀN BÓNG ==================== */}
      {poleModalOpen && (
        <div
          onClick={() => setPoleModalOpen(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h4 className="font-extrabold text-base text-slate-900">
                  {editingPole ? `Cập nhật Trụ đèn ${editingPole.code}` : `Thêm Trụ Đèn — ${asset.code}`}
                </h4>
                <p className="text-xs text-slate-500">
                  Khai báo vị trí (hỗ trợ trụ giữa 2 hố) và sơ đồ bóng đọc trực tiếp từ dưới đất
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setPoleModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePoleForm} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 space-y-4 text-xs sm:text-sm bg-slate-50/60">
                {formError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                    {formError}
                  </div>
                )}

                {/* 1. Vị trí trụ trên sân */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <h5 className="text-xs font-extrabold uppercase text-slate-700 tracking-wider">
                    1. Định danh &amp; Vị trí Trụ đèn
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="pole-hole" className="block text-xs font-bold text-slate-700 mb-1">
                        Hố chính *
                      </label>
                      <select
                        id="pole-hole"
                        value={formHole}
                        onChange={(e) => {
                          const nextH = Number(e.target.value);
                          setFormHole(nextH);
                          setFormSharedHoles((prev) => prev.filter((x) => x !== nextH));
                        }}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                      >
                        <optgroup label="Hố có đèn đêm (Sông Bé)">
                          <option value={7}>Hố 7</option>
                          <option value={8}>Hố 8</option>
                          <option value={9}>Hố 9</option>
                          <option value={0}>Khu chung / Đường xe</option>
                        </optgroup>
                        <optgroup label="Hố khác (nếu mở rộng)">
                          {[1, 2, 3, 4, 5, 6].map((h) => (
                            <option key={h} value={h}>
                              Hố {h}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="pole-code" className="block text-xs font-bold text-slate-700 mb-1">
                        Mã trụ đèn *
                      </label>
                      <input
                        id="pole-code"
                        type="text"
                        required
                        value={formCode}
                        onChange={(e) => setFormCode(e.target.value)}
                        placeholder="VD: D7/8-F1, P9-G1"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold uppercase outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="pole-zone" className="block text-xs font-bold text-slate-700 mb-1">
                        Khu vực vị trí
                      </label>
                      <select
                        id="pole-zone"
                        value={formZone}
                        onChange={(e) => setFormZone(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                      >
                        {ZONE_OPTIONS.map((z) => (
                          <option key={z} value={z}>
                            {z}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Trụ chiếu đa hướng / nằm giữa 2 hố: Chọn hố chiếu chung */}
                  {formHole > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="block text-xs font-bold text-slate-700">
                          Trụ chiếu đa hướng / nằm giữa 2 hố? Chọn thêm Hố chiếu chung (tùy chọn):
                        </span>
                        {suggestedNearbyHole &&
                          suggestedNearbyHole !== formHole &&
                          !formSharedHoles.includes(suggestedNearbyHole) && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                              Điểm chấm nằm gần Hố {suggestedNearbyHole}
                            </span>
                          )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[7, 8, 9]
                          .filter((h) => h !== formHole)
                          .map((h) => {
                            const checked = formSharedHoles.includes(h);
                            const isSuggested = suggestedNearbyHole === h && !checked;
                            return (
                              <button
                                key={h}
                                type="button"
                                onClick={() => {
                                  setFormSharedHoles((prev) =>
                                    prev.includes(h)
                                      ? prev.filter((x) => x !== h)
                                      : [...prev, h].sort((a, b) => a - b)
                                  );
                                  if (
                                    !checked &&
                                    !SHARED_ZONE_OPTIONS.some((opt) => opt.zone === formZone)
                                  ) {
                                    setFormZone('Giữa 2 Fairway');
                                  }
                                }}
                                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : isSuggested
                                      ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {checked
                                  ? `Đang chiếu chung Hố ${h}`
                                  : isSuggested
                                    ? `+ Chiếu chung Hố ${h} (Gợi ý)`
                                    : `+ Chiếu chung Hố ${h}`}
                              </button>
                            );
                          })}
                      </div>

                      {formSharedHoles.length > 0 && (() => {
                        const targetHole = formSharedHoles[0];
                        const activeOpt =
                          SHARED_ZONE_OPTIONS.find((opt) => opt.zone === formZone) ||
                          SHARED_ZONE_OPTIONS[0];
                        return (
                          <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/80 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-indigo-950">
                                Kiểu giao giữa Hố {formHole} &amp; Hố {targetHole}:
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFormLayoutMode('MATRIX');
                                  setFormFaces(
                                    buildSharedPolePresetFaces(
                                      formHole,
                                      targetHole,
                                      activeOpt.relation
                                    )
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
                              >
                                Áp mẫu 2 mặt ({activeOpt.shortLabel})
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {SHARED_ZONE_OPTIONS.map((opt) => {
                                const selected = formZone === opt.zone;
                                return (
                                  <button
                                    key={opt.relation}
                                    type="button"
                                    onClick={() => setFormZone(opt.zone)}
                                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                      selected
                                        ? 'bg-white text-indigo-900 border-indigo-500 shadow-2xs'
                                        : 'bg-white/70 text-slate-700 border-indigo-200/70 hover:bg-white'
                                    }`}
                                  >
                                    {opt.shortLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="pole-landmark" className="block text-xs font-bold text-slate-700 mb-1">
                        Mốc nhận diện thực địa
                      </label>
                      <input
                        id="pole-landmark"
                        type="text"
                        value={formLandmark}
                        onChange={(e) => setFormLandmark(e.target.value)}
                        placeholder="VD: Cạnh bunker trái, cách đường buggy 8m"
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="pole-cab" className="block text-xs font-bold text-slate-700 mb-1">
                        Tủ điện / CB &amp; Loại bóng
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          id="pole-cab"
                          type="text"
                          value={formCabinet}
                          onChange={(e) => setFormCabinet(e.target.value)}
                          placeholder="Tủ Hố 7"
                          className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-600"
                        />
                        <input
                          type="text"
                          value={formLampSpecs}
                          onChange={(e) => setFormLampSpecs(e.target.value)}
                          placeholder="LED 1000W"
                          className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  </div>

                  {/* GPS chân trụ */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCaptureGps}
                      disabled={gettingGps}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {gettingGps ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                      ) : (
                        <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>Lấy tọa độ GPS hiện tại</span>
                    </button>
                    {formGpsLat && formGpsLng && (
                      <span className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 px-2 py-1 rounded-md inline-flex items-center gap-1.5">
                        {formGpsLat}, {formGpsLng}
                        <button
                          type="button"
                          onClick={() => {
                            setFormGpsLat('');
                            setFormGpsLng('');
                          }}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {(formCourseMapPin || formHoleMapPin) && (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md">
                        Đã chấm vị trí trên bản đồ sân
                      </span>
                    )}
                  </div>
                </section>

                {/* 2. Cấu hình Sơ đồ Bóng đèn (Không cần leo trụ dán số) */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <h5 className="text-xs font-extrabold uppercase text-slate-700 tracking-wider">
                    2. Sơ đồ Giàn Bóng Đèn (Xác định bóng từ dưới đất)
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormLayoutMode('MATRIX')}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        formLayoutMode === 'MATRIX'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-extrabold text-xs">
                        <Layers className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Giàn Tầng × Cột</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Khuyên dùng cho giàn ngang 1 mặt hoặc 2 mặt chiếu 2 hố
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormLayoutMode('PHOTO')}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        formLayoutMode === 'PHOTO'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-extrabold text-xs">
                        <Camera className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Ảnh đầu trụ</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Chụp zoom từ dưới đất &amp; chấm bóng trực tiếp trên ảnh
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormLayoutMode('GRID')}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        formLayoutMode === 'GRID'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-extrabold text-xs">
                        <LayoutGrid className="w-3.5 h-3.5 text-slate-600" />
                        <span>Số lượng đơn giản</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Chỉ đánh số liên tiếp #1..#N theo tổng số bóng
                      </p>
                    </button>
                  </div>

                  {/* MATRIX CONFIG */}
                  {formLayoutMode === 'MATRIX' && (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 font-semibold">Mẫu nhanh:</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormFaces([
                              { id: 'f1', label: `Mặt hướng Hố ${formHole || 7}`, rows: 2, cols: 3 },
                            ])
                          }
                          className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                        >
                          1 mặt (2×3 = 6)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFormFaces([
                              { id: 'f1', label: `Mặt hướng Hố ${formHole || 7}`, rows: 2, cols: 4 },
                            ])
                          }
                          className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                        >
                          1 mặt (2×4 = 8)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFormFaces([
                              {
                                id: 'f1',
                                label: `Mặt hướng Hố ${formHole || 7}`,
                                rows: 3,
                                cols: 4,
                                tierCols: [4, 3, 2],
                              },
                            ])
                          }
                          className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold cursor-pointer"
                        >
                          Nhiều tầng lệch (4-3-2)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const hA = formHole || 7;
                            const hB = formSharedHoles[0] || (hA === 7 ? 8 : hA === 8 ? 9 : 8);
                            setFormFaces(buildSharedPolePresetFaces(hA, hB, 'FAIRWAY_FAIRWAY'));
                          }}
                          className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold cursor-pointer"
                        >
                          2 mặt · 2 Fairway
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const hA = formHole || 7;
                            const hB = formSharedHoles[0] || (hA === 7 ? 8 : hA === 8 ? 9 : 8);
                            setFormFaces(buildSharedPolePresetFaces(hA, hB, 'GREEN_TEE'));
                          }}
                          className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold cursor-pointer"
                        >
                          2 mặt · Green &amp; Tee
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {formFaces.map((face, idx) => {
                          const tierCounts = getFaceTierCols(face);
                          const suggestedHole =
                            idx === 0
                              ? formHole || 7
                              : formSharedHoles[idx - 1] || formHole || 8;

                          const updateFaceTierCount = (newRows: number) => {
                            const clampedRows = Math.max(1, Math.min(6, Math.round(newRows) || 1));
                            setFormFaces((prev) =>
                              prev.map((f, i) => {
                                if (i !== idx) return f;
                                const cur = getFaceTierCols(f);
                                const fillVal = cur[cur.length - 1] || f.cols || 3;
                                const nextTierCols = Array.from(
                                  { length: clampedRows },
                                  (_, r) => cur[r] ?? fillVal
                                );
                                const isUniform = nextTierCols.every((v) => v === nextTierCols[0]);
                                return {
                                  ...f,
                                  rows: clampedRows,
                                  cols: Math.max(...nextTierCols),
                                  tierCols: isUniform ? undefined : nextTierCols,
                                };
                              })
                            );
                          };

                          const updateSingleTierCols = (tierIdx: number, nextVal: number) => {
                            const clampedVal = Math.max(1, Math.min(12, Math.round(nextVal) || 1));
                            setFormFaces((prev) =>
                              prev.map((f, i) => {
                                if (i !== idx) return f;
                                const nextTierCols = [...getFaceTierCols(f)];
                                nextTierCols[tierIdx] = clampedVal;
                                const isUniform = nextTierCols.every((v) => v === nextTierCols[0]);
                                return {
                                  ...f,
                                  rows: nextTierCols.length,
                                  cols: Math.max(...nextTierCols),
                                  tierCols: isUniform ? undefined : nextTierCols,
                                };
                              })
                            );
                          };

                          return (
                            <div
                              key={face.id}
                              className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5"
                            >
                              <div className="grid grid-cols-12 gap-2 items-end">
                                <div className="col-span-12 sm:col-span-7">
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <label className="block text-[11px] font-bold text-slate-700">
                                      Tên mặt chiếu #{idx + 1}
                                    </label>
                                    <span className="text-[10px] font-extrabold text-emerald-700 tabular-nums">
                                      {formatFaceLayoutSummary(face)}
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    value={face.label}
                                    onChange={(e) =>
                                      setFormFaces((prev) =>
                                        prev.map((f, i) =>
                                          i === idx ? { ...f, label: e.target.value } : f
                                        )
                                      )
                                    }
                                    placeholder={`VD: Mặt chiếu Fairway Hố ${suggestedHole}`}
                                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                                  />
                                </div>
                                <div className="col-span-9 sm:col-span-4">
                                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                    Số tầng trên mặt này (1–6)
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => updateFaceTierCount(tierCounts.length - 1)}
                                      disabled={tierCounts.length <= 1}
                                      className="min-h-[36px] min-w-[34px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                                      aria-label="Giảm số tầng"
                                    >
                                      −
                                    </button>
                                    <input
                                      type="number"
                                      min={1}
                                      max={6}
                                      value={tierCounts.length}
                                      onChange={(e) => updateFaceTierCount(Number(e.target.value))}
                                      className="w-full min-h-[36px] px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-center tabular-nums outline-none focus:border-emerald-600"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => updateFaceTierCount(tierCounts.length + 1)}
                                      disabled={tierCounts.length >= 6}
                                      className="min-h-[36px] min-w-[34px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                                      aria-label="Tăng số tầng"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                                <div className="col-span-3 sm:col-span-1 flex justify-end">
                                  {formFaces.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFormFaces((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="Xóa mặt này"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Gợi ý đặt nhanh hướng chiếu */}
                              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                <span className="text-slate-500 font-semibold mr-0.5">
                                  Đặt nhanh hướng:
                                </span>
                                {(['Fairway', 'Green', 'Tee'] as const).map((dir) => (
                                  <button
                                    key={dir}
                                    type="button"
                                    onClick={() =>
                                      setFormFaces((prev) =>
                                        prev.map((f, i) =>
                                          i === idx
                                            ? {
                                                ...f,
                                                label: `Mặt chiếu ${dir} Hố ${suggestedHole}`,
                                              }
                                            : f
                                        )
                                      )
                                    }
                                    className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-emerald-400 text-slate-700 font-bold cursor-pointer"
                                  >
                                    {dir} Hố {suggestedHole}
                                  </button>
                                ))}
                              </div>

                              {/* Số bóng riêng từng tầng (từ trên xuống dưới) */}
                              <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
                                <span className="block text-[11px] font-bold text-slate-600">
                                  Số bóng trên từng tầng (điều chỉnh riêng nếu các tầng khác số bóng):
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                  {tierCounts.map((colCnt, tIdx) => (
                                    <div
                                      key={tIdx}
                                      className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5"
                                    >
                                      <span className="text-[11px] font-bold text-slate-700 shrink-0">
                                        Tầng {tIdx + 1}
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => updateSingleTierCols(tIdx, colCnt - 1)}
                                          disabled={colCnt <= 1}
                                          className="w-7 h-7 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                                          aria-label={`Giảm số bóng tầng ${tIdx + 1}`}
                                        >
                                          −
                                        </button>
                                        <input
                                          type="number"
                                          min={1}
                                          max={12}
                                          value={colCnt}
                                          onChange={(e) =>
                                            updateSingleTierCols(tIdx, Number(e.target.value))
                                          }
                                          className="w-11 h-7 rounded-md border border-slate-200 text-xs font-extrabold text-center tabular-nums outline-none focus:border-emerald-600"
                                          aria-label={`Số bóng tầng ${tIdx + 1}`}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => updateSingleTierCols(tIdx, colCnt + 1)}
                                          disabled={colCnt >= 12}
                                          className="w-7 h-7 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-xs font-extrabold cursor-pointer"
                                          aria-label={`Tăng số bóng tầng ${tIdx + 1}`}
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        {formFaces.length < 4 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setFormFaces((prev) => [
                                ...prev,
                                {
                                  id: `face-${Date.now()}`,
                                  label: `Mặt ${prev.length + 1}`,
                                  rows: 2,
                                  cols: 3,
                                },
                              ])
                            }
                            className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Thêm mặt chiếu khác</span>
                          </button>
                        ) : (
                          <span />
                        )}
                        <span className="text-xs font-extrabold text-slate-800 tabular-nums">
                          Tổng số bóng: {computeTotalLampsFromFaces(formFaces)} bóng
                        </span>
                      </div>
                    </div>
                  )}

                  {/* PHOTO CONFIG */}
                  {formLayoutMode === 'PHOTO' && (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                        <div>
                          <label htmlFor="pole-photo-lamps" className="block text-xs font-bold text-slate-700 mb-1">
                            Tổng số bóng trên trụ (1..36) *
                          </label>
                          <input
                            id="pole-photo-lamps"
                            type="number"
                            min={1}
                            max={36}
                            value={formLampCount}
                            onChange={(e) => setFormLampCount(Number(e.target.value))}
                            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 font-bold outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div className="pt-4 sm:pt-5">
                          <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                            {uploadingHeadPhoto ? (
                              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                            ) : (
                              <Camera className="w-4 h-4 text-emerald-600" />
                            )}
                            <span>{formHeadPhotoUrl ? 'Đổi ảnh đầu trụ' : 'Chụp / Tải ảnh đầu trụ'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={(e) => {
                                handleHeadPhotoSelect(e.target.files);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </div>
                      {formHeadPhotoUrl && (
                        <div className="rounded-xl border border-slate-200 p-2 bg-slate-950 relative">
                          <img
                            src={formHeadPhotoUrl}
                            alt="Xem trước ảnh đầu trụ"
                            className="max-h-44 mx-auto object-contain rounded-lg"
                          />
                          <p className="text-[11px] text-slate-300 text-center mt-1.5">
                            Sau khi bấm Lưu, bấm &ldquo;Chỉnh vị trí bóng trên ảnh&rdquo; ngay trên thẻ trụ để chấm #1..#{formLampCount}.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* GRID CONFIG */}
                  {formLayoutMode === 'GRID' && (
                    <div className="pt-1">
                      <label htmlFor="pole-lamps" className="block text-xs font-bold text-slate-700 mb-1">
                        Tổng số bóng trên trụ (1..36) *
                      </label>
                      <input
                        id="pole-lamps"
                        type="number"
                        min={1}
                        max={36}
                        required
                        value={formLampCount}
                        onChange={(e) => setFormLampCount(Number(e.target.value))}
                        className="w-full sm:w-44 min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 font-bold outline-none focus:border-emerald-600"
                      />
                    </div>
                  )}

                  {/* 3. Phân loại từng bóng trên trụ: LED vs Halogen (tụ + tăng phô) */}
                  {(() => {
                    const previewCount =
                      formLayoutMode === 'MATRIX'
                        ? Math.max(1, Math.min(36, computeTotalLampsFromFaces(formFaces)))
                        : Math.max(1, Math.min(36, Math.round(formLampCount || 1)));
                    const previewTypes = syncPoleLampTypes(previewCount, formLampTypes, formLampSpecs);
                    const previewLed = previewTypes.filter((t) => t === 'LED').length;
                    const previewHal = previewTypes.filter((t) => t === 'HALOGEN').length;

                    return (
                      <div className="pt-3 border-t border-slate-100 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-800">
                            Phân loại từng bóng (LED / Halogen dùng tụ &amp; tăng phô):
                          </span>
                          <span className="text-[11px] font-bold tabular-nums">
                            <span className="text-sky-700">{previewLed} LED</span>
                            <span className="text-slate-400 mx-1">·</span>
                            <span className="text-orange-700">{previewHal} Halogen</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setFormLampTypes(Array.from({ length: previewCount }, () => 'LED'))
                            }
                            className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                          >
                            Đặt toàn bộ LED
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormLampTypes(Array.from({ length: previewCount }, () => 'HALOGEN'))
                            }
                            className="px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 font-bold cursor-pointer"
                          >
                            Đặt toàn bộ Halogen (tụ &amp; tăng phô)
                          </button>
                          <span className="text-slate-500">
                            Hoặc bấm từng bóng bên dưới để đổi riêng LED ↔ HAL:
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {previewTypes.map((lt, idx) => {
                            const lampNo = idx + 1;
                            const label =
                              formLayoutMode === 'MATRIX'
                                ? getLampDisplayLabel(
                                    { lampLayoutMode: 'MATRIX', lampFaces: formFaces },
                                    lampNo
                                  )
                                    .replace(/^Mặt\s+/i, '')
                                    .replace(/Tầng\s+/i, 'T')
                                    .replace(/\s*-\s*Bóng\s+/i, '-')
                                : `#${lampNo}`;
                            return (
                              <button
                                key={lampNo}
                                type="button"
                                onClick={() => {
                                  const next = [...previewTypes];
                                  next[idx] = lt === 'LED' ? 'HALOGEN' : 'LED';
                                  setFormLampTypes(next);
                                }}
                                title={`Bóng #${lampNo} (${label}) — Nhấn để đổi giữa LED và Halogen`}
                                className={`min-h-[34px] px-2 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                                  lt === 'HALOGEN'
                                    ? 'bg-orange-50 border-orange-300 text-orange-900 hover:bg-orange-100'
                                    : 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100'
                                }`}
                              >
                                <span className="tabular-nums">{label}</span>
                                <span
                                  className={`px-1 rounded text-[9px] font-black ${
                                    lt === 'HALOGEN'
                                      ? 'bg-orange-600 text-white'
                                      : 'bg-sky-600 text-white'
                                  }`}
                                >
                                  {lt === 'HALOGEN' ? 'HAL' : 'LED'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </section>

                <div>
                  <label htmlFor="pole-note" className="block text-xs font-bold text-slate-700 mb-1">
                    Ghi chú thêm (nếu có)
                  </label>
                  <input
                    id="pole-note"
                    type="text"
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    placeholder="VD: Trụ cao 18m, dùng chung nguồn với hố bên cạnh..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPoleModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingPole ? 'Lưu thay đổi' : 'Thêm trụ đèn'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ==================== MODAL CHI TIẾT TỪNG BÓNG (TÌNH TRẠNG SÁNG + SỬA CHỮA + LỊCH SỬ) ==================== */}
      <LampDetailModal
        isOpen={Boolean(activeLampTarget && activeLampPole)}
        asset={asset}
        pole={activeLampPole}
        lampNo={activeLampTarget?.lampNo ?? null}
        repairLogs={repairLogs}
        staffUsers={staffUsers}
        onClose={() => setActiveLampTarget(null)}
        onChangeLampStatus={handleSetSingleLampStatus}
        onChangeLampType={handleSetSingleLampType}
        onSaveRepairLog={onSaveRepairLog}
        onDeleteRepairLog={onDeleteRepairLog}
        onPreviewPhoto={onPreviewPhoto}
      />
    </div>
  );
}
