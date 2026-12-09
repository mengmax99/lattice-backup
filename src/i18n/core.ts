export type UiLanguage =
  | "zh-CN"
  | "en-US"
  | "fr-FR"
  | "ru-RU"
  | "ko-KR"
  | "ar-SA";

export const localeTags: Record<UiLanguage, string> = {
  "zh-CN": "zh-CN",
  "en-US": "en-US",
  "fr-FR": "fr-FR",
  "ru-RU": "ru-RU",
  "ko-KR": "ko-KR",
  "ar-SA": "ar-SA"
};

type MessageParams = Record<string, string | number>;
type PluralMessage = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
type LocalizedMessage = string | PluralMessage;

const countMessages = {
  files: {
    "zh-CN": "{count} 个文件",
    "en-US": { one: "{count} file", other: "{count} files" },
    "fr-FR": { one: "{count} fichier", other: "{count} fichiers" },
    "ru-RU": {
      one: "{count} файл",
      few: "{count} файла",
      many: "{count} файлов",
      other: "{count} файла"
    },
    "ko-KR": "{count}개 파일",
    "ar-SA": {
      zero: "لا ملفات",
      one: "ملف واحد",
      two: "ملفان",
      few: "{count} ملفات",
      many: "{count} ملفًا",
      other: "{count} ملف"
    }
  },
  sourceFiles: {
    "zh-CN": "{count} 个源文件",
    "en-US": { one: "{count} source file", other: "{count} source files" },
    "fr-FR": { one: "{count} fichier source", other: "{count} fichiers sources" },
    "ru-RU": {
      one: "{count} исходный файл",
      few: "{count} исходных файла",
      many: "{count} исходных файлов",
      other: "{count} исходного файла"
    },
    "ko-KR": "{count}개 원본 파일",
    "ar-SA": {
      zero: "لا ملفات مصدر",
      one: "ملف مصدر واحد",
      two: "ملفا مصدر",
      few: "{count} ملفات مصدر",
      many: "{count} ملف مصدر",
      other: "{count} ملف مصدر"
    }
  },
  sourceFolders: {
    "zh-CN": "{count} 个源目录",
    "en-US": { one: "{count} source folder", other: "{count} source folders" },
    "fr-FR": { one: "{count} dossier source", other: "{count} dossiers sources" },
    "ru-RU": {
      one: "{count} исходная папка",
      few: "{count} исходные папки",
      many: "{count} исходных папок",
      other: "{count} исходной папки"
    },
    "ko-KR": "{count}개 원본 폴더",
    "ar-SA": {
      zero: "لا مجلدات مصدر",
      one: "مجلد مصدر واحد",
      two: "مجلدا مصدر",
      few: "{count} مجلدات مصدر",
      many: "{count} مجلد مصدر",
      other: "{count} مجلد مصدر"
    }
  },
  targets: {
    "zh-CN": "{count} 个目标",
    "en-US": { one: "{count} target", other: "{count} targets" },
    "fr-FR": { one: "{count} cible", other: "{count} cibles" },
    "ru-RU": {
      one: "{count} назначение",
      few: "{count} назначения",
      many: "{count} назначений",
      other: "{count} назначения"
    },
    "ko-KR": "{count}개 대상",
    "ar-SA": {
      zero: "لا أهداف",
      one: "هدف واحد",
      two: "هدفان",
      few: "{count} أهداف",
      many: "{count} هدفًا",
      other: "{count} هدف"
    }
  },
  records: {
    "zh-CN": "{count} 条本地任务记录",
    "en-US": { one: "{count} local task record", other: "{count} local task records" },
    "fr-FR": { one: "{count} tâche locale", other: "{count} tâches locales" },
    "ru-RU": {
      one: "{count} локальная запись",
      few: "{count} локальные записи",
      many: "{count} локальных записей",
      other: "{count} локальной записи"
    },
    "ko-KR": "{count}개 로컬 작업 기록",
    "ar-SA": {
      zero: "لا سجلات مهام محلية",
      one: "سجل مهمة محلي واحد",
      two: "سجلان محليان",
      few: "{count} سجلات مهام محلية",
      many: "{count} سجل مهمة محليًا",
      other: "{count} سجل مهمة محلي"
    }
  },
  runs: {
    "zh-CN": "{count} 次任务",
    "en-US": { one: "{count} run", other: "{count} runs" },
    "fr-FR": { one: "{count} exécution", other: "{count} exécutions" },
    "ru-RU": {
      one: "{count} запуск",
      few: "{count} запуска",
      many: "{count} запусков",
      other: "{count} запуска"
    },
    "ko-KR": "{count}회 실행",
    "ar-SA": {
      zero: "لا عمليات تشغيل",
      one: "عملية تشغيل واحدة",
      two: "عمليتا تشغيل",
      few: "{count} عمليات تشغيل",
      many: "{count} عملية تشغيل",
      other: "{count} عملية تشغيل"
    }
  },
  templates: {
    "zh-CN": "{count} 个任务模板",
    "en-US": { one: "{count} task template", other: "{count} task templates" },
    "fr-FR": { one: "{count} modèle de tâche", other: "{count} modèles de tâches" },
    "ru-RU": {
      one: "{count} шаблон задачи",
      few: "{count} шаблона задач",
      many: "{count} шаблонов задач",
      other: "{count} шаблона задач"
    },
    "ko-KR": "{count}개 작업 템플릿",
    "ar-SA": {
      zero: "لا قوالب مهام",
      one: "قالب مهمة واحد",
      two: "قالبا مهمة",
      few: "{count} قوالب مهام",
      many: "{count} قالب مهمة",
      other: "{count} قالب مهمة"
    }
  },
  streams: {
    "zh-CN": "{count} 路并发",
    "en-US": { one: "{count} stream", other: "{count} streams" },
    "fr-FR": { one: "{count} flux", other: "{count} flux" },
    "ru-RU": {
      one: "{count} поток",
      few: "{count} потока",
      many: "{count} потоков",
      other: "{count} потока"
    },
    "ko-KR": "{count}개 스트림",
    "ar-SA": {
      zero: "لا تدفقات",
      one: "تدفق واحد",
      two: "تدفقان",
      few: "{count} تدفقات",
      many: "{count} تدفقًا",
      other: "{count} تدفق"
    }
  },
  duplicateFiles: {
    "zh-CN": "{count} 个重复文件",
    "en-US": { one: "{count} duplicate file", other: "{count} duplicate files" },
    "fr-FR": { one: "{count} doublon", other: "{count} doublons" },
    "ru-RU": {
      one: "{count} дубликат",
      few: "{count} дубликата",
      many: "{count} дубликатов",
      other: "{count} дубликата"
    },
    "ko-KR": "{count}개 중복 파일",
    "ar-SA": {
      zero: "لا ملفات مكررة",
      one: "ملف مكرر واحد",
      two: "ملفان مكرران",
      few: "{count} ملفات مكررة",
      many: "{count} ملفًا مكررًا",
      other: "{count} ملف مكرر"
    }
  },
  identicalFiles: {
    "zh-CN": "{count} 个相同文件",
    "en-US": { one: "{count} identical file", other: "{count} identical files" },
    "fr-FR": { one: "{count} fichier identique", other: "{count} fichiers identiques" },
    "ru-RU": {
      one: "{count} идентичный файл",
      few: "{count} идентичных файла",
      many: "{count} идентичных файлов",
      other: "{count} идентичного файла"
    },
    "ko-KR": "{count}개 동일 파일",
    "ar-SA": {
      zero: "لا ملفات متطابقة",
      one: "ملف متطابق واحد",
      two: "ملفان متطابقان",
      few: "{count} ملفات متطابقة",
      many: "{count} ملفًا متطابقًا",
      other: "{count} ملف متطابق"
    }
  },
  items: {
    "zh-CN": "{count} 项",
    "en-US": { one: "{count} item", other: "{count} items" },
    "fr-FR": { one: "{count} élément", other: "{count} éléments" },
    "ru-RU": {
      one: "{count} элемент",
      few: "{count} элемента",
      many: "{count} элементов",
      other: "{count} элемента"
    },
    "ko-KR": "{count}개 항목",
    "ar-SA": {
      zero: "لا عناصر",
      one: "عنصر واحد",
      two: "عنصران",
      few: "{count} عناصر",
      many: "{count} عنصرًا",
      other: "{count} عنصر"
    }
  },
  verifiedFiles: {
    "zh-CN": "{count} 个文件通过校验",
    "en-US": { one: "{count} verified file", other: "{count} verified files" },
    "fr-FR": { one: "{count} fichier vérifié", other: "{count} fichiers vérifiés" },
    "ru-RU": {
      one: "{count} проверенный файл",
      few: "{count} проверенных файла",
      many: "{count} проверенных файлов",
      other: "{count} проверенного файла"
    },
    "ko-KR": "{count}개 파일 검증됨",
    "ar-SA": {
      zero: "لا ملفات تم التحقق منها",
      one: "ملف واحد تم التحقق منه",
      two: "ملفان تم التحقق منهما",
      few: "{count} ملفات تم التحقق منها",
      many: "{count} ملفًا تم التحقق منه",
      other: "{count} ملف تم التحقق منه"
    }
  },
  destinationBackups: {
    "zh-CN": "{count} 个目标的备份",
    "en-US": { one: "{count} target backup", other: "{count} target backups" },
    "fr-FR": { one: "{count} sauvegarde cible", other: "{count} sauvegardes cibles" },
    "ru-RU": {
      one: "{count} копия назначения",
      few: "{count} копии назначений",
      many: "{count} копий назначений",
      other: "{count} копии назначения"
    },
    "ko-KR": "{count}개 대상 백업",
    "ar-SA": {
      zero: "لا نسخ احتياطية إلى أهداف",
      one: "نسخة احتياطية إلى هدف واحد",
      two: "نسختان احتياطيتان إلى هدفين",
      few: "{count} نسخ احتياطية إلى أهداف",
      many: "{count} نسخة احتياطية إلى هدف",
      other: "{count} نسخة احتياطية إلى هدف"
    }
  },
  reusedFiles: {
    "zh-CN": "{count} 个复用文件",
    "en-US": { one: "{count} reused file", other: "{count} reused files" },
    "fr-FR": { one: "{count} fichier réutilisé", other: "{count} fichiers réutilisés" },
    "ru-RU": {
      one: "{count} повторно использованный файл",
      few: "{count} повторно использованных файла",
      many: "{count} повторно использованных файлов",
      other: "{count} повторно использованного файла"
    },
    "ko-KR": "{count}개 재사용 파일",
    "ar-SA": {
      zero: "لا ملفات معاد استخدامها",
      one: "ملف واحد أعيد استخدامه",
      two: "ملفان أعيد استخدامهما",
      few: "{count} ملفات أعيد استخدامها",
      many: "{count} ملفًا أعيد استخدامه",
      other: "{count} ملف أعيد استخدامه"
    }
  },
  addedFiles: {
    "zh-CN": "{count} 个新增文件",
    "en-US": { one: "{count} added file", other: "{count} added files" },
    "fr-FR": { one: "{count} fichier ajouté", other: "{count} fichiers ajoutés" },
    "ru-RU": {
      one: "{count} добавленный файл",
      few: "{count} добавленных файла",
      many: "{count} добавленных файлов",
      other: "{count} добавленного файла"
    },
    "ko-KR": "{count}개 추가 파일",
    "ar-SA": {
      zero: "لا ملفات مضافة",
      one: "ملف واحد مضاف",
      two: "ملفان مضافان",
      few: "{count} ملفات مضافة",
      many: "{count} ملفًا مضافًا",
      other: "{count} ملف مضاف"
    }
  },
  modifiedFiles: {
    "zh-CN": "{count} 个修改文件",
    "en-US": { one: "{count} modified file", other: "{count} modified files" },
    "fr-FR": { one: "{count} fichier modifié", other: "{count} fichiers modifiés" },
    "ru-RU": {
      one: "{count} изменённый файл",
      few: "{count} изменённых файла",
      many: "{count} изменённых файлов",
      other: "{count} изменённого файла"
    },
    "ko-KR": "{count}개 수정 파일",
    "ar-SA": {
      zero: "لا ملفات معدلة",
      one: "ملف واحد معدل",
      two: "ملفان معدلان",
      few: "{count} ملفات معدلة",
      many: "{count} ملفًا معدلًا",
      other: "{count} ملف معدل"
    }
  },
  deletedCandidates: {
    "zh-CN": "{count} 个删除候选",
    "en-US": { one: "{count} deleted candidate", other: "{count} deleted candidates" },
    "fr-FR": { one: "{count} candidat à la suppression", other: "{count} candidats à la suppression" },
    "ru-RU": {
      one: "{count} кандидат на удаление",
      few: "{count} кандидата на удаление",
      many: "{count} кандидатов на удаление",
      other: "{count} кандидата на удаление"
    },
    "ko-KR": "{count}개 삭제 후보",
    "ar-SA": {
      zero: "لا مرشحات حذف",
      one: "مرشح حذف واحد",
      two: "مرشحا حذف",
      few: "{count} مرشحات حذف",
      many: "{count} مرشح حذف",
      other: "{count} مرشح حذف"
    }
  },
  hardLinks: {
    "zh-CN": "{count} 个硬链接",
    "en-US": { one: "{count} hard link", other: "{count} hard links" },
    "fr-FR": { one: "{count} lien physique", other: "{count} liens physiques" },
    "ru-RU": {
      one: "{count} жёсткая ссылка",
      few: "{count} жёсткие ссылки",
      many: "{count} жёстких ссылок",
      other: "{count} жёсткой ссылки"
    },
    "ko-KR": "{count}개 하드 링크",
    "ar-SA": {
      zero: "لا روابط صلبة",
      one: "رابط صلب واحد",
      two: "رابطان صلبان",
      few: "{count} روابط صلبة",
      many: "{count} رابطًا صلبًا",
      other: "{count} رابط صلب"
    }
  },
  reviewItems: {
    "zh-CN": "{count} 项待检查",
    "en-US": { one: "{count} item needs review", other: "{count} items need review" },
    "fr-FR": { one: "{count} élément à vérifier", other: "{count} éléments à vérifier" },
    "ru-RU": {
      one: "{count} элемент требует проверки",
      few: "{count} элемента требуют проверки",
      many: "{count} элементов требуют проверки",
      other: "{count} элемента требуют проверки"
    },
    "ko-KR": "{count}개 항목 검토 필요",
    "ar-SA": {
      zero: "لا عناصر تحتاج إلى مراجعة",
      one: "عنصر واحد يحتاج إلى مراجعة",
      two: "عنصران يحتاجان إلى مراجعة",
      few: "{count} عناصر تحتاج إلى مراجعة",
      many: "{count} عنصرًا يحتاج إلى مراجعة",
      other: "{count} عنصر يحتاج إلى مراجعة"
    }
  },
  frameSequence: {
    "zh-CN": "连贯 {count} 帧",
    "en-US": { one: "{count}-frame sequence", other: "{count}-frame sequence" },
    "fr-FR": { one: "séquence de {count} image", other: "séquence de {count} images" },
    "ru-RU": {
      one: "последовательность из {count} кадра",
      few: "последовательность из {count} кадров",
      many: "последовательность из {count} кадров",
      other: "последовательность из {count} кадра"
    },
    "ko-KR": "{count}프레임 연속",
    "ar-SA": {
      zero: "تسلسل من 0 إطارات",
      one: "إطار واحد",
      two: "تسلسل من إطارين",
      few: "تسلسل من {count} إطارات",
      many: "تسلسل من {count} إطارًا",
      other: "تسلسل من {count} إطار"
    }
  },
  snapshotCopies: {
    "zh-CN": "保留 {count} 份快照",
    "en-US": { one: "Keep {count} snapshot", other: "Keep {count} snapshots" },
    "fr-FR": { one: "Conserver {count} instantané", other: "Conserver {count} instantanés" },
    "ru-RU": {
      one: "Хранить {count} снимок",
      few: "Хранить {count} снимка",
      many: "Хранить {count} снимков",
      other: "Хранить {count} снимка"
    },
    "ko-KR": "스냅샷 {count}개 보존",
    "ar-SA": {
      zero: "الاحتفاظ بـ 0 لقطة",
      one: "الاحتفاظ بلقطة واحدة",
      two: "الاحتفاظ بلقطتين",
      few: "الاحتفاظ بـ {count} لقطات",
      many: "الاحتفاظ بـ {count} لقطة",
      other: "الاحتفاظ بـ {count} لقطة"
    }
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const timeMessages = {
  zero: {
    "zh-CN": "0 秒",
    "en-US": "0 seconds",
    "fr-FR": "0 seconde",
    "ru-RU": "0 секунд",
    "ko-KR": "0초",
    "ar-SA": "0 ثانية"
  },
  milliseconds: {
    "zh-CN": "{count} 毫秒",
    "en-US": { one: "{count} millisecond", other: "{count} milliseconds" },
    "fr-FR": { one: "{count} milliseconde", other: "{count} millisecondes" },
    "ru-RU": {
      one: "{count} миллисекунда",
      few: "{count} миллисекунды",
      many: "{count} миллисекунд",
      other: "{count} миллисекунды"
    },
    "ko-KR": "{count}밀리초",
    "ar-SA": {
      zero: "0 مللي ثانية",
      one: "مللي ثانية واحدة",
      two: "مللي ثانيتان",
      few: "{count} مللي ثانية",
      many: "{count} مللي ثانية",
      other: "{count} مللي ثانية"
    }
  },
  seconds: {
    "zh-CN": "{count} 秒",
    "en-US": { one: "{count} second", other: "{count} seconds" },
    "fr-FR": { one: "{count} seconde", other: "{count} secondes" },
    "ru-RU": {
      one: "{count} секунда",
      few: "{count} секунды",
      many: "{count} секунд",
      other: "{count} секунды"
    },
    "ko-KR": "{count}초",
    "ar-SA": {
      zero: "0 ثانية",
      one: "ثانية واحدة",
      two: "ثانيتان",
      few: "{count} ثوانٍ",
      many: "{count} ثانية",
      other: "{count} ثانية"
    }
  },
  minutes: {
    "zh-CN": "{count} 分",
    "en-US": { one: "{count} minute", other: "{count} minutes" },
    "fr-FR": { one: "{count} minute", other: "{count} minutes" },
    "ru-RU": {
      one: "{count} минута",
      few: "{count} минуты",
      many: "{count} минут",
      other: "{count} минуты"
    },
    "ko-KR": "{count}분",
    "ar-SA": {
      zero: "0 دقيقة",
      one: "دقيقة واحدة",
      two: "دقيقتان",
      few: "{count} دقائق",
      many: "{count} دقيقة",
      other: "{count} دقيقة"
    }
  },
  hours: {
    "zh-CN": "{count} 小时",
    "en-US": { one: "{count} hour", other: "{count} hours" },
    "fr-FR": { one: "{count} heure", other: "{count} heures" },
    "ru-RU": {
      one: "{count} час",
      few: "{count} часа",
      many: "{count} часов",
      other: "{count} часа"
    },
    "ko-KR": "{count}시간",
    "ar-SA": {
      zero: "0 ساعة",
      one: "ساعة واحدة",
      two: "ساعتان",
      few: "{count} ساعات",
      many: "{count} ساعة",
      other: "{count} ساعة"
    }
  },
  combine: {
    "zh-CN": "{first} {second}",
    "en-US": "{first} {second}",
    "fr-FR": "{first} et {second}",
    "ru-RU": "{first} {second}",
    "ko-KR": "{first} {second}",
    "ar-SA": "{first} و{second}"
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const weekdayMessages = {
  monday: {
    "zh-CN": "周一",
    "en-US": "Monday",
    "fr-FR": "lundi",
    "ru-RU": "понедельник",
    "ko-KR": "월요일",
    "ar-SA": "الاثنين"
  },
  tuesday: {
    "zh-CN": "周二",
    "en-US": "Tuesday",
    "fr-FR": "mardi",
    "ru-RU": "вторник",
    "ko-KR": "화요일",
    "ar-SA": "الثلاثاء"
  },
  wednesday: {
    "zh-CN": "周三",
    "en-US": "Wednesday",
    "fr-FR": "mercredi",
    "ru-RU": "среда",
    "ko-KR": "수요일",
    "ar-SA": "الأربعاء"
  },
  thursday: {
    "zh-CN": "周四",
    "en-US": "Thursday",
    "fr-FR": "jeudi",
    "ru-RU": "четверг",
    "ko-KR": "목요일",
    "ar-SA": "الخميس"
  },
  friday: {
    "zh-CN": "周五",
    "en-US": "Friday",
    "fr-FR": "vendredi",
    "ru-RU": "пятница",
    "ko-KR": "금요일",
    "ar-SA": "الجمعة"
  },
  saturday: {
    "zh-CN": "周六",
    "en-US": "Saturday",
    "fr-FR": "samedi",
    "ru-RU": "суббота",
    "ko-KR": "토요일",
    "ar-SA": "السبت"
  },
  sunday: {
    "zh-CN": "周日",
    "en-US": "Sunday",
    "fr-FR": "dimanche",
    "ru-RU": "воскресенье",
    "ko-KR": "일요일",
    "ar-SA": "الأحد"
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const scheduleMessages = {
  manual: {
    "zh-CN": "仅手动运行",
    "en-US": "Manual only",
    "fr-FR": "Manuel uniquement",
    "ru-RU": "Только вручную",
    "ko-KR": "수동 전용",
    "ar-SA": "يدوي فقط"
  },
  daily: {
    "zh-CN": "每天 {time}",
    "en-US": "Daily at {time}",
    "fr-FR": "Chaque jour à {time}",
    "ru-RU": "Ежедневно в {time}",
    "ko-KR": "매일 {time}",
    "ar-SA": "يوميًا الساعة {time}"
  },
  weekly: {
    "zh-CN": "每{day} {time}",
    "en-US": "{day} at {time}",
    "fr-FR": "{day} à {time}",
    "ru-RU": "{day} в {time}",
    "ko-KR": "{day} {time}",
    "ar-SA": "{day} الساعة {time}"
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const progressMessages = {
  scanEnumerating: {
    "zh-CN": "正在建立文件索引",
    "en-US": "Building the file index",
    "fr-FR": "Création de l'index des fichiers",
    "ru-RU": "Создание индекса файлов",
    "ko-KR": "파일 인덱스 생성 중",
    "ar-SA": "جارٍ إنشاء فهرس الملفات"
  },
  scanHashing: {
    "zh-CN": "正在计算 {count} 个文件的内容指纹",
    "en-US": {
      one: "Calculating a content fingerprint for {count} file",
      other: "Calculating content fingerprints for {count} files"
    },
    "fr-FR": {
      one: "Calcul de l'empreinte de {count} fichier",
      other: "Calcul des empreintes de {count} fichiers"
    },
    "ru-RU": {
      one: "Вычисление отпечатка: {count} файл",
      few: "Вычисление отпечатков: {count} файла",
      many: "Вычисление отпечатков: {count} файлов",
      other: "Вычисление отпечатков: {count} файла"
    },
    "ko-KR": "{count}개 파일의 콘텐츠 지문 계산 중",
    "ar-SA": {
      zero: "لا ملفات لحساب بصماتها",
      one: "حساب بصمة ملف واحد",
      two: "حساب بصمتي ملفين",
      few: "حساب بصمات {count} ملفات",
      many: "حساب بصمات {count} ملفًا",
      other: "حساب بصمات {count} ملف"
    }
  },
  scanMedia: {
    "zh-CN": "正在读取 {count} 个媒体文件的轨道与画面信息",
    "en-US": {
      one: "Reading tracks and frames from {count} media file",
      other: "Reading tracks and frames from {count} media files"
    },
    "fr-FR": {
      one: "Lecture des pistes et images de {count} fichier multimédia",
      other: "Lecture des pistes et images de {count} fichiers multimédias"
    },
    "ru-RU": {
      one: "Чтение дорожек и кадров: {count} медиафайл",
      few: "Чтение дорожек и кадров: {count} медиафайла",
      many: "Чтение дорожек и кадров: {count} медиафайлов",
      other: "Чтение дорожек и кадров: {count} медиафайла"
    },
    "ko-KR": "{count}개 미디어 파일의 트랙과 프레임 읽는 중",
    "ar-SA": {
      zero: "لا ملفات وسائط للقراءة",
      one: "قراءة مسارات وإطارات ملف وسائط واحد",
      two: "قراءة مسارات وإطارات ملفي وسائط",
      few: "قراءة مسارات وإطارات {count} ملفات وسائط",
      many: "قراءة مسارات وإطارات {count} ملف وسائط",
      other: "قراءة مسارات وإطارات {count} ملف وسائط"
    }
  },
  scanGrouping: {
    "zh-CN": "正在整理重复文件与备份计划",
    "en-US": "Preparing duplicate groups and the backup plan",
    "fr-FR": "Préparation des doublons et du plan de sauvegarde",
    "ru-RU": "Подготовка групп дубликатов и плана копирования",
    "ko-KR": "중복 그룹과 백업 계획 정리 중",
    "ar-SA": "جارٍ إعداد مجموعات التكرار وخطة النسخ"
  },
  scanComplete: {
    "zh-CN": "扫描与查重已完成",
    "en-US": "Scan and deduplication complete",
    "fr-FR": "Analyse et déduplication terminées",
    "ru-RU": "Сканирование и дедупликация завершены",
    "ko-KR": "검사 및 중복 제거 완료",
    "ar-SA": "اكتمل الفحص وإزالة التكرار"
  },
  backupPreparing: {
    "zh-CN": "正在准备多目标写入",
    "en-US": "Preparing multi-target write",
    "fr-FR": "Préparation de l'écriture multi-cible",
    "ru-RU": "Подготовка записи на несколько назначений",
    "ko-KR": "다중 대상 쓰기 준비 중",
    "ar-SA": "جارٍ تحضير الكتابة إلى عدة أهداف"
  },
  backupCopying: {
    "zh-CN": "正在复制并校验目标文件",
    "en-US": "Copying and verifying destination files",
    "fr-FR": "Copie et vérification des fichiers cibles",
    "ru-RU": "Копирование и проверка файлов назначения",
    "ko-KR": "대상 파일 복사 및 검증 중",
    "ar-SA": "جارٍ نسخ ملفات الهدف والتحقق منها"
  },
  backupComplete: {
    "zh-CN": "备份、校验与报告均已完成",
    "en-US": "Backup, verification, and reports completed",
    "fr-FR": "Sauvegarde, vérification et rapports terminés",
    "ru-RU": "Копирование, проверка и отчёты завершены",
    "ko-KR": "백업, 검증 및 보고서 완료",
    "ar-SA": "اكتمل النسخ والتحقق والتقارير"
  },
  restorePreparing: {
    "zh-CN": "正在准备恢复文件",
    "en-US": "Preparing restore",
    "fr-FR": "Préparation de la restauration",
    "ru-RU": "Подготовка восстановления",
    "ko-KR": "복원 준비 중",
    "ar-SA": "جارٍ تحضير الاستعادة"
  },
  restoreCopying: {
    "zh-CN": "正在复制并校验恢复文件",
    "en-US": "Copying and verifying restored files",
    "fr-FR": "Copie et vérification des fichiers restaurés",
    "ru-RU": "Копирование и проверка восстанавливаемых файлов",
    "ko-KR": "복원 파일 복사 및 검증 중",
    "ar-SA": "جارٍ نسخ الملفات المستعادة والتحقق منها"
  },
  restoreComplete: {
    "zh-CN": "恢复完成",
    "en-US": "Restore complete",
    "fr-FR": "Restauration terminée",
    "ru-RU": "Восстановление завершено",
    "ko-KR": "복원 완료",
    "ar-SA": "اكتملت الاستعادة"
  },
  restoreCancelled: {
    "zh-CN": "恢复已取消",
    "en-US": "Restore cancelled",
    "fr-FR": "Restauration annulée",
    "ru-RU": "Восстановление отменено",
    "ko-KR": "복원 취소됨",
    "ar-SA": "أُلغيت الاستعادة"
  },
  verifyPreparing: {
    "zh-CN": "正在准备校验快照",
    "en-US": "Preparing snapshot verification",
    "fr-FR": "Préparation de la vérification de l'instantané",
    "ru-RU": "Подготовка проверки снимка",
    "ko-KR": "스냅샷 검증 준비 중",
    "ar-SA": "جارٍ تحضير التحقق من اللقطة"
  },
  verifyHashing: {
    "zh-CN": "正在校验快照文件",
    "en-US": "Verifying snapshot files",
    "fr-FR": "Vérification des fichiers de l'instantané",
    "ru-RU": "Проверка файлов снимка",
    "ko-KR": "스냅샷 파일 검증 중",
    "ar-SA": "جارٍ التحقق من ملفات اللقطة"
  },
  verifyComplete: {
    "zh-CN": "快照校验完成",
    "en-US": "Snapshot verification complete",
    "fr-FR": "Vérification de l'instantané terminée",
    "ru-RU": "Проверка снимка завершена",
    "ko-KR": "스냅샷 검증 완료",
    "ar-SA": "اكتمل التحقق من اللقطة"
  },
  verifyCancelled: {
    "zh-CN": "验证已取消",
    "en-US": "Verification cancelled",
    "fr-FR": "Vérification annulée",
    "ru-RU": "Проверка отменена",
    "ko-KR": "검증 취소됨",
    "ar-SA": "أُلغي التحقق"
  },
  remotePreparing: {
    "zh-CN": "正在建立远程连接",
    "en-US": "Establishing the remote connection",
    "fr-FR": "Établissement de la connexion distante",
    "ru-RU": "Установка удалённого подключения",
    "ko-KR": "원격 연결 설정 중",
    "ar-SA": "جارٍ إنشاء الاتصال البعيد"
  },
  remoteTransferring: {
    "zh-CN": "正在上传并写入远端",
    "en-US": "Uploading and writing to the remote target",
    "fr-FR": "Téléversement vers la cible distante",
    "ru-RU": "Загрузка и запись на удалённое назначение",
    "ko-KR": "원격 대상으로 업로드 및 쓰기 중",
    "ar-SA": "جارٍ الرفع والكتابة إلى الهدف البعيد"
  },
  remoteComplete: {
    "zh-CN": "远程传输完成",
    "en-US": "Remote transfer complete",
    "fr-FR": "Transfert distant terminé",
    "ru-RU": "Удалённая передача завершена",
    "ko-KR": "원격 전송 완료",
    "ar-SA": "اكتمل النقل البعيد"
  },
  eta: {
    "zh-CN": "预计剩余 {duration}",
    "en-US": "{duration} remaining",
    "fr-FR": "{duration} restantes",
    "ru-RU": "Осталось: {duration}",
    "ko-KR": "남은 시간 {duration}",
    "ar-SA": "المتبقي {duration}"
  },
  verifyAfterCopyWithHash: {
    "zh-CN": "回读目标文件并使用 {algorithm} 比对。",
    "en-US": "Read back the destination and compare it with {algorithm}.",
    "fr-FR": "Relit le fichier cible et le compare avec {algorithm}.",
    "ru-RU": "Перечитывает файл назначения и сравнивает его по {algorithm}.",
    "ko-KR": "대상 파일을 다시 읽고 {algorithm}로 비교합니다.",
    "ar-SA": "يعيد قراءة ملف الهدف ويقارنه باستخدام {algorithm}."
  },
  freeSpace: {
    "zh-CN": "可用 {size}",
    "en-US": "{size} free",
    "fr-FR": "{size} disponibles",
    "ru-RU": "Свободно {size}",
    "ko-KR": "{size} 사용 가능",
    "ar-SA": "المتاح {size}"
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const updateMessages = {
  title: {
    "zh-CN": "应用更新",
    "en-US": "Application updates",
    "fr-FR": "Mises à jour de l'application",
    "ru-RU": "Обновления приложения",
    "ko-KR": "앱 업데이트",
    "ar-SA": "تحديثات التطبيق"
  },
  description: {
    "zh-CN": "自动检查新版本，但只在你确认后下载和安装。",
    "en-US": "Automatically checks for new versions, but downloads and installs only after your confirmation.",
    "fr-FR": "Recherche automatiquement les nouvelles versions, mais ne les télécharge et installe qu'après confirmation.",
    "ru-RU": "Автоматически проверяет новые версии, но скачивает и устанавливает только после подтверждения.",
    "ko-KR": "새 버전을 자동으로 확인하지만 사용자가 확인한 뒤에만 다운로드하고 설치합니다.",
    "ar-SA": "يتحقق تلقائيًا من الإصدارات الجديدة، لكنه لا ينزّلها ويثبتها إلا بعد موافقتك."
  },
  currentVersion: {
    "zh-CN": "当前版本 {version}",
    "en-US": "Current version {version}",
    "fr-FR": "Version actuelle {version}",
    "ru-RU": "Текущая версия {version}",
    "ko-KR": "현재 버전 {version}",
    "ar-SA": "الإصدار الحالي {version}"
  },
  lastChecked: {
    "zh-CN": "上次检查：{date}",
    "en-US": "Last checked: {date}",
    "fr-FR": "Dernière vérification : {date}",
    "ru-RU": "Последняя проверка: {date}",
    "ko-KR": "마지막 확인: {date}",
    "ar-SA": "آخر تحقق: {date}"
  },
  automatic: {
    "zh-CN": "自动检查更新",
    "en-US": "Automatically check for updates",
    "fr-FR": "Rechercher automatiquement les mises à jour",
    "ru-RU": "Автоматически проверять обновления",
    "ko-KR": "자동으로 업데이트 확인",
    "ar-SA": "التحقق التلقائي من التحديثات"
  },
  automaticHelp: {
    "zh-CN": "启动后检查一次，之后每 24 小时最多检查一次。",
    "en-US": "Checks once after startup and no more than once every 24 hours.",
    "fr-FR": "Vérifie une fois au démarrage et au maximum une fois toutes les 24 heures.",
    "ru-RU": "Проверяет один раз после запуска и не чаще одного раза в 24 часа.",
    "ko-KR": "시작 후 한 번 확인하며 이후 24시간에 최대 한 번 확인합니다.",
    "ar-SA": "يتحقق مرة بعد البدء وعلى الأكثر مرة كل 24 ساعة."
  },
  checkNow: {
    "zh-CN": "立即检查",
    "en-US": "Check now",
    "fr-FR": "Vérifier maintenant",
    "ru-RU": "Проверить сейчас",
    "ko-KR": "지금 확인",
    "ar-SA": "التحقق الآن"
  },
  checking: {
    "zh-CN": "正在检查更新…",
    "en-US": "Checking for updates…",
    "fr-FR": "Recherche de mises à jour…",
    "ru-RU": "Проверка обновлений…",
    "ko-KR": "업데이트 확인 중…",
    "ar-SA": "جارٍ التحقق من التحديثات…"
  },
  upToDate: {
    "zh-CN": "已是最新版本",
    "en-US": "You are up to date",
    "fr-FR": "Vous utilisez la dernière version",
    "ru-RU": "Установлена последняя версия",
    "ko-KR": "최신 버전을 사용 중입니다",
    "ar-SA": "لديك أحدث إصدار"
  },
  available: {
    "zh-CN": "发现新版本 {version}",
    "en-US": "Version {version} is available",
    "fr-FR": "La version {version} est disponible",
    "ru-RU": "Доступна версия {version}",
    "ko-KR": "{version} 버전을 사용할 수 있습니다",
    "ar-SA": "الإصدار {version} متاح"
  },
  downloadInstall: {
    "zh-CN": "下载并安装",
    "en-US": "Download and install",
    "fr-FR": "Télécharger et installer",
    "ru-RU": "Скачать и установить",
    "ko-KR": "다운로드 및 설치",
    "ar-SA": "تنزيل وتثبيت"
  },
  later: {
    "zh-CN": "稍后",
    "en-US": "Later",
    "fr-FR": "Plus tard",
    "ru-RU": "Позже",
    "ko-KR": "나중에",
    "ar-SA": "لاحقًا"
  },
  downloading: {
    "zh-CN": "正在下载更新：{percent}%",
    "en-US": "Downloading update: {percent}%",
    "fr-FR": "Téléchargement de la mise à jour : {percent} %",
    "ru-RU": "Загрузка обновления: {percent}%",
    "ko-KR": "업데이트 다운로드 중: {percent}%",
    "ar-SA": "جارٍ تنزيل التحديث: {percent}%"
  },
  installing: {
    "zh-CN": "下载完成，正在启动安装程序…",
    "en-US": "Download complete. Starting the installer…",
    "fr-FR": "Téléchargement terminé. Lancement de l'installateur…",
    "ru-RU": "Загрузка завершена. Запуск установщика…",
    "ko-KR": "다운로드 완료. 설치 프로그램을 시작하는 중…",
    "ar-SA": "اكتمل التنزيل. جارٍ تشغيل المثبت…"
  },
  failed: {
    "zh-CN": "检查或安装更新失败：{error}",
    "en-US": "Update check or installation failed: {error}",
    "fr-FR": "Échec de la recherche ou de l'installation : {error}",
    "ru-RU": "Ошибка проверки или установки обновления: {error}",
    "ko-KR": "업데이트 확인 또는 설치 실패: {error}",
    "ar-SA": "فشل التحقق من التحديث أو تثبيته: {error}"
  },
  notConfigured: {
    "zh-CN": "此构建尚未配置更新服务器和签名公钥。",
    "en-US": "This build has no update server or signing public key configured.",
    "fr-FR": "Cette version n'a pas de serveur de mise à jour ni de clé publique configurés.",
    "ru-RU": "В этой сборке не настроены сервер обновлений и открытый ключ подписи.",
    "ko-KR": "이 빌드에는 업데이트 서버와 서명 공개 키가 구성되어 있지 않습니다.",
    "ar-SA": "لم يتم إعداد خادم تحديث ومفتاح توقيع عام لهذا الإصدار."
  },
  taskRunning: {
    "zh-CN": "请先等待当前备份、扫描或上传任务结束。",
    "en-US": "Wait for the current backup, scan, or upload task to finish first.",
    "fr-FR": "Attendez d'abord la fin de la sauvegarde, de l'analyse ou du téléversement en cours.",
    "ru-RU": "Сначала дождитесь завершения текущего копирования, сканирования или загрузки.",
    "ko-KR": "현재 백업, 검사 또는 업로드 작업이 끝날 때까지 기다리세요.",
    "ar-SA": "انتظر أولًا حتى تكتمل مهمة النسخ أو الفحص أو الرفع الحالية."
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

const errorMessages = {
  errorPermissionDenied: {
    "zh-CN": "没有权限访问该位置。请检查文件或文件夹的访问权限。",
    "en-US": "Permission denied. Check access rights for this file or folder.",
    "fr-FR": "Accès refusé. Vérifiez les droits d'accès à ce fichier ou dossier.",
    "ru-RU": "Доступ запрещён. Проверьте права доступа к этому файлу или папке.",
    "ko-KR": "액세스가 거부되었습니다. 이 파일이나 폴더의 접근 권한을 확인하세요.",
    "ar-SA": "تم رفض الوصول. تحقق من حقوق الوصول إلى هذا الملف أو المجلد."
  },
  errorDiskFull: {
    "zh-CN": "磁盘空间不足。请释放空间或选择其他位置。",
    "en-US": "Not enough disk space. Free up space or choose another location.",
    "fr-FR": "Espace disque insuffisant. Libérez de l'espace ou choisissez un autre emplacement.",
    "ru-RU": "Недостаточно места на диске. Освободите место или выберите другое расположение.",
    "ko-KR": "디스크 공간이 부족합니다. 공간을 확보하거나 다른 위치를 선택하세요.",
    "ar-SA": "لا توجد مساحة كافية على القرص. حرّر مساحة أو اختر موقعًا آخر."
  },
  errorPathNotFound: {
    "zh-CN": "找不到指定的文件或文件夹。它可能已被移动或删除。",
    "en-US": "The file or folder could not be found. It may have been moved or deleted.",
    "fr-FR": "Le fichier ou dossier est introuvable. Il a peut-être été déplacé ou supprimé.",
    "ru-RU": "Файл или папка не найдены. Возможно, они перемещены или удалены.",
    "ko-KR": "파일이나 폴더를 찾을 수 없습니다. 이동되었거나 삭제되었을 수 있습니다.",
    "ar-SA": "تعذر العثور على الملف أو المجلد. ربما تم نقله أو حذفه."
  },
  errorFileInUse: {
    "zh-CN": "文件正被其他程序使用。请关闭该程序后重试。",
    "en-US": "The file is in use by another program. Close it and try again.",
    "fr-FR": "Le fichier est utilisé par un autre programme. Fermez-le puis réessayez.",
    "ru-RU": "Файл используется другой программой. Закройте её и повторите попытку.",
    "ko-KR": "다른 프로그램에서 파일을 사용 중입니다. 해당 프로그램을 닫고 다시 시도하세요.",
    "ar-SA": "الملف قيد الاستخدام من برنامج آخر. أغلقه ثم أعد المحاولة."
  },
  errorPathTooLong: {
    "zh-CN": "文件路径过长，Windows 无法处理。请缩短文件夹层级或名称。",
    "en-US": "The file path is too long for Windows. Shorten the folder depth or names.",
    "fr-FR": "Le chemin du fichier est trop long pour Windows. Raccourcissez l'arborescence ou les noms.",
    "ru-RU": "Путь к файлу слишком длинный для Windows. Сократите вложенность или имена папок.",
    "ko-KR": "파일 경로가 Windows에서 처리할 수 있는 길이를 초과했습니다. 폴더 깊이나 이름을 줄이세요.",
    "ar-SA": "مسار الملف طويل جدًا لويندوز. قلّل عمق المجلدات أو أسماءها."
  },
  errorInvalidPath: {
    "zh-CN": "路径或文件名包含 Windows 不支持的字符。",
    "en-US": "The path or file name contains characters Windows does not support.",
    "fr-FR": "Le chemin ou le nom de fichier contient des caractères non pris en charge par Windows.",
    "ru-RU": "Путь или имя файла содержит символы, не поддерживаемые Windows.",
    "ko-KR": "경로나 파일 이름에 Windows에서 지원하지 않는 문자가 있습니다.",
    "ar-SA": "يحتوي المسار أو اسم الملف على أحرف لا يدعمها ويندوز."
  },
  errorNetworkUnavailable: {
    "zh-CN": "无法连接到网络位置。请检查网络、地址和凭据。",
    "en-US": "Cannot reach the network location. Check the network, address and credentials.",
    "fr-FR": "Impossible d'atteindre l'emplacement réseau. Vérifiez le réseau, l'adresse et les identifiants.",
    "ru-RU": "Не удаётся подключиться к сетевому расположению. Проверьте сеть, адрес и учётные данные.",
    "ko-KR": "네트워크 위치에 연결할 수 없습니다. 네트워크, 주소, 자격 증명을 확인하세요.",
    "ar-SA": "تعذر الوصول إلى الموقع الشبكي. تحقق من الشبكة والعنوان وبيانات الاعتماد."
  },
  errorTimeout: {
    "zh-CN": "操作超时。请检查网络或目标位置后重试。",
    "en-US": "The operation timed out. Check the network or destination and try again.",
    "fr-FR": "L'opération a expiré. Vérifiez le réseau ou la destination puis réessayez.",
    "ru-RU": "Время операции истекло. Проверьте сеть или назначение и повторите попытку.",
    "ko-KR": "작업 시간이 초과되었습니다. 네트워크나 대상 위치를 확인한 후 다시 시도하세요.",
    "ar-SA": "انتهت مهلة العملية. تحقق من الشبكة أو الوجهة ثم أعد المحاولة."
  },
  errorManifestMissing: {
    "zh-CN": "找不到快照清单或其中的文件。快照可能不完整或已被移动。",
    "en-US": "The snapshot manifest or its files are missing. The snapshot may be incomplete or moved.",
    "fr-FR": "Le manifeste de l'instantané ou ses fichiers sont introuvables. L'instantané est peut-être incomplet ou déplacé.",
    "ru-RU": "Манифест снимка или его файлы не найдены. Возможно, снимок неполный или перемещён.",
    "ko-KR": "스냅샷 매니페스트나 해당 파일을 찾을 수 없습니다. 스냅샷이 불완전하거나 이동되었을 수 있습니다.",
    "ar-SA": "بيان اللقطة أو ملفاته مفقودة. قد تكون اللقطة غير مكتملة أو تم نقلها."
  },
  errorManifestInvalid: {
    "zh-CN": "快照清单无效或版本不受支持，无法读取此快照。",
    "en-US": "The snapshot manifest is invalid or its version is unsupported.",
    "fr-FR": "Le manifeste de l'instantané est invalide ou sa version n'est pas prise en charge.",
    "ru-RU": "Манифест снимка недействителен или его версия не поддерживается.",
    "ko-KR": "스냅샷 매니페스트가 유효하지 않거나 지원되지 않는 버전입니다.",
    "ar-SA": "بيان اللقطة غير صالح أو إصداره غير مدعوم."
  },
  errorSnapshotMismatch: {
    "zh-CN": "快照标识与清单不一致，请重新选择快照。",
    "en-US": "The snapshot ID does not match the manifest. Select the snapshot again.",
    "fr-FR": "L'identifiant de l'instantané ne correspond pas au manifeste. Sélectionnez à nouveau l'instantané.",
    "ru-RU": "Идентификатор снимка не совпадает с манифестом. Выберите снимок заново.",
    "ko-KR": "스냅샷 ID가 매니페스트와 일치하지 않습니다. 스냅샷을 다시 선택하세요.",
    "ar-SA": "معرّف اللقطة لا يطابق البيان. اختر اللقطة مرة أخرى."
  },
  errorDestinationInsideSnapshot: {
    "zh-CN": "恢复目标不能位于快照目录内。请选择其他文件夹。",
    "en-US": "The restore destination cannot be inside the snapshot folder. Choose another folder.",
    "fr-FR": "La destination de restauration ne peut pas se trouver dans le dossier de l'instantané. Choisissez un autre dossier.",
    "ru-RU": "Папка восстановления не может находиться внутри папки снимка. Выберите другую папку.",
    "ko-KR": "복원 대상은 스냅샷 폴더 안에 있을 수 없습니다. 다른 폴더를 선택하세요.",
    "ar-SA": "لا يمكن أن تكون وجهة الاستعادة داخل مجلد اللقطة. اختر مجلدًا آخر."
  },
  errorUnsafePath: {
    "zh-CN": "快照中包含不安全的路径，已拒绝处理。",
    "en-US": "The snapshot contains an unsafe path and was rejected.",
    "fr-FR": "L'instantané contient un chemin non sécurisé ; l'opération a été refusée.",
    "ru-RU": "Снимок содержит небезопасный путь; обработка отклонена.",
    "ko-KR": "스냅샷에 안전하지 않은 경로가 있어 처리를 거부했습니다.",
    "ar-SA": "تحتوي اللقطة على مسار غير آمن وتم رفض المعالجة."
  },
  errorSessionExpired: {
    "zh-CN": "扫描会话已失效，请重新扫描。",
    "en-US": "The scan session is no longer valid. Scan again.",
    "fr-FR": "La session d'analyse n'est plus valide. Relancez l'analyse.",
    "ru-RU": "Сеанс сканирования больше недействителен. Запустите сканирование снова.",
    "ko-KR": "검사 세션이 더 이상 유효하지 않습니다. 다시 검사하세요.",
    "ar-SA": "لم تعد جلسة الفحص صالحة. أعد الفحص."
  },
  errorIntegrityMismatch: {
    "zh-CN": "内容校验不一致，文件可能已损坏。",
    "en-US": "Content verification failed. The file may be corrupted.",
    "fr-FR": "La vérification du contenu a échoué. Le fichier est peut-être corrompu.",
    "ru-RU": "Проверка содержимого не пройдена. Возможно, файл повреждён.",
    "ko-KR": "내용 검증이 일치하지 않습니다. 파일이 손상되었을 수 있습니다.",
    "ar-SA": "فشل التحقق من المحتوى. قد يكون الملف تالفًا."
  },
  errorCredentialStore: {
    "zh-CN": "无法访问 Windows 凭据管理器，密码无法保存或读取。",
    "en-US": "Cannot access Windows Credential Manager to save or read the password.",
    "fr-FR": "Impossible d'accéder au Gestionnaire d'identifiants Windows pour enregistrer ou lire le mot de passe.",
    "ru-RU": "Нет доступа к диспетчеру учётных данных Windows для сохранения или чтения пароля.",
    "ko-KR": "Windows 자격 증명 관리자에 접근할 수 없어 비밀번호를 저장하거나 읽을 수 없습니다.",
    "ar-SA": "تعذر الوصول إلى إدارة بيانات الاعتماد في ويندوز لحفظ كلمة المرور أو قراءتها."
  }
} as const satisfies Record<string, Record<UiLanguage, LocalizedMessage>>;

export const messageCatalog = {
  ...countMessages,
  ...errorMessages,
  timeZero: timeMessages.zero,
  timeMilliseconds: timeMessages.milliseconds,
  timeSeconds: timeMessages.seconds,
  timeMinutes: timeMessages.minutes,
  timeHours: timeMessages.hours,
  timeCombine: timeMessages.combine,
  weekdayMonday: weekdayMessages.monday,
  weekdayTuesday: weekdayMessages.tuesday,
  weekdayWednesday: weekdayMessages.wednesday,
  weekdayThursday: weekdayMessages.thursday,
  weekdayFriday: weekdayMessages.friday,
  weekdaySaturday: weekdayMessages.saturday,
  weekdaySunday: weekdayMessages.sunday,
  scheduleManual: scheduleMessages.manual,
  scheduleDaily: scheduleMessages.daily,
  scheduleWeekly: scheduleMessages.weekly,
  taskDefaultName: {
    "zh-CN": "备份任务 {count}",
    "en-US": "Backup task {count}",
    "fr-FR": "Tâche de sauvegarde {count}",
    "ru-RU": "Задача резервного копирования {count}",
    "ko-KR": "백업 작업 {count}",
    "ar-SA": "مهمة نسخ احتياطي {count}"
  },
  progressScanEnumerating: progressMessages.scanEnumerating,
  progressScanHashing: progressMessages.scanHashing,
  progressScanMedia: progressMessages.scanMedia,
  progressScanGrouping: progressMessages.scanGrouping,
  progressScanComplete: progressMessages.scanComplete,
  progressBackupPreparing: progressMessages.backupPreparing,
  progressBackupCopying: progressMessages.backupCopying,
  progressBackupComplete: progressMessages.backupComplete,
  progressRestorePreparing: progressMessages.restorePreparing,
  progressRestoreCopying: progressMessages.restoreCopying,
  progressRestoreComplete: progressMessages.restoreComplete,
  progressRestoreCancelled: progressMessages.restoreCancelled,
  progressVerifyPreparing: progressMessages.verifyPreparing,
  progressVerifyHashing: progressMessages.verifyHashing,
  progressVerifyComplete: progressMessages.verifyComplete,
  progressVerifyCancelled: progressMessages.verifyCancelled,
  restoreToastCompleted: {
    "zh-CN": "恢复完成，文件已写入所选目录",
    "en-US": "Restore complete; files were written to the selected folder",
    "fr-FR": "Restauration terminée ; les fichiers ont été écrits dans le dossier sélectionné",
    "ru-RU": "Восстановление завершено; файлы записаны в выбранную папку",
    "ko-KR": "복원 완료: 선택한 폴더에 파일을 기록했습니다",
    "ar-SA": "اكتملت الاستعادة؛ كُتبت الملفات في المجلد المحدد"
  },
  restoreToastWarnings: {
    "zh-CN": "{count} 个项目需要检查",
    "en-US": "{count} items need review",
    "fr-FR": "{count} éléments à vérifier",
    "ru-RU": "Требуют проверки: {count}",
    "ko-KR": "검토할 항목 {count}개",
    "ar-SA": "{count} عناصر تحتاج إلى مراجعة"
  },
  restoreToastCancelled: {
    "zh-CN": "恢复已取消，已完成的文件保留",
    "en-US": "Restore cancelled; completed files were kept",
    "fr-FR": "Restauration annulée ; les fichiers terminés sont conservés",
    "ru-RU": "Восстановление отменено; завершённые файлы сохранены",
    "ko-KR": "복원 취소됨: 완료된 파일은 유지됩니다",
    "ar-SA": "أُلغيت الاستعادة؛ أُبقيت الملفات المكتملة"
  },
  restoreSnapshotsFound: {
    "zh-CN": "找到 {count} 个可恢复快照",
    "en-US": "Found {count} restorable snapshots",
    "fr-FR": "{count} instantanés restaurables trouvés",
    "ru-RU": "Найдено восстанавливаемых снимков: {count}",
    "ko-KR": "복원 가능한 스냅샷 {count}개 발견",
    "ar-SA": "عُثر على {count} لقطات قابلة للاستعادة"
  },
  restoreSelectedCount: {
    "zh-CN": "已选择 {count} 个文件",
    "en-US": "{count} files selected",
    "fr-FR": "{count} fichiers sélectionnés",
    "ru-RU": "Выбрано файлов: {count}",
    "ko-KR": "{count}개 파일 선택됨",
    "ar-SA": "تم تحديد {count} ملفات"
  },
  restorePageOf: {
    "zh-CN": "第 {page} / {pages} 页",
    "en-US": "Page {page} of {pages}",
    "fr-FR": "Page {page} sur {pages}",
    "ru-RU": "Страница {page} из {pages}",
    "ko-KR": "{pages}페이지 중 {page}페이지",
    "ar-SA": "الصفحة {page} من {pages}"
  },
  restoreIssuesMore: {
    "zh-CN": "仅显示前 {count} 条，其余请查看统计。",
    "en-US": "Showing the first {count} entries only.",
    "fr-FR": "Seules les {count} premières entrées sont affichées.",
    "ru-RU": "Показаны только первые {count} записей.",
    "ko-KR": "처음 {count}개 항목만 표시됩니다.",
    "ar-SA": "تُعرض أول {count} إدخالات فقط."
  },
  restoreSummaryLine: {
    "zh-CN": "将恢复 {count} 个文件（{size}）到所选目录。",
    "en-US": "Restore {count} files ({size}) into the selected folder.",
    "fr-FR": "Restaurer {count} fichiers ({size}) dans le dossier sélectionné.",
    "ru-RU": "Восстановить файлов: {count} ({size}) в выбранную папку.",
    "ko-KR": "선택한 폴더로 {count}개 파일({size})을 복원합니다.",
    "ar-SA": "استعادة {count} ملفات ({size}) إلى المجلد المحدد."
  },
  verifyToastCompleted: {
    "zh-CN": "验证完成，快照内所有文件完好",
    "en-US": "Verification complete; every file in the snapshot is intact",
    "fr-FR": "Vérification terminée ; tous les fichiers de l'instantané sont intacts",
    "ru-RU": "Проверка завершена; все файлы снимка целы",
    "ko-KR": "검증 완료: 스냅샷의 모든 파일이 온전합니다",
    "ar-SA": "اكتمل التحقق؛ جميع ملفات اللقطة سليمة"
  },
  verifyToastWarnings: {
    "zh-CN": "验证完成，{count} 个文件异常",
    "en-US": "Verification complete; {count} files have issues",
    "fr-FR": "Vérification terminée ; {count} fichiers posent problème",
    "ru-RU": "Проверка завершена; проблемных файлов: {count}",
    "ko-KR": "검증 완료: 문제가 있는 파일 {count}개",
    "ar-SA": "اكتمل التحقق؛ {count} ملفات بها مشكلات"
  },
  verifyToastCancelled: {
    "zh-CN": "验证已取消，已校验结果保留",
    "en-US": "Verification cancelled; checked results were kept",
    "fr-FR": "Vérification annulée ; les résultats déjà vérifiés sont conservés",
    "ru-RU": "Проверка отменена; проверенные результаты сохранены",
    "ko-KR": "검증 취소됨: 확인된 결과는 유지됩니다",
    "ar-SA": "أُلغي التحقق؛ أُبقيت النتائج التي تم فحصها"
  },
  verifyScopeLine: {
    "zh-CN": "快照包含 {count} 个文件 · {size}",
    "en-US": "Snapshot contains {count} files · {size}",
    "fr-FR": "L'instantané contient {count} fichiers · {size}",
    "ru-RU": "Снимок содержит файлов: {count} · {size}",
    "ko-KR": "스냅샷에 {count}개 파일 · {size}",
    "ar-SA": "تحتوي اللقطة على {count} ملفات · {size}"
  },
  verifyIssueMissing: {
    "zh-CN": "快照目录中找不到该文件。",
    "en-US": "This file is missing from the snapshot folder.",
    "fr-FR": "Ce fichier est absent du dossier de l'instantané.",
    "ru-RU": "Этот файл отсутствует в папке снимка.",
    "ko-KR": "스냅샷 폴더에서 이 파일을 찾을 수 없습니다.",
    "ar-SA": "هذا الملف مفقود من مجلد اللقطة."
  },
  verifyIssueSizeMismatch: {
    "zh-CN": "清单记录 {expected} 字节，实际 {actual} 字节。",
    "en-US": "Manifest records {expected} bytes, but the file has {actual}.",
    "fr-FR": "Le manifeste indique {expected} octets, mais le fichier en contient {actual}.",
    "ru-RU": "В манифесте указано {expected} байт, фактически {actual}.",
    "ko-KR": "매니페스트에는 {expected}바이트로 기록되어 있지만 실제 파일은 {actual}바이트입니다.",
    "ar-SA": "يسجل البيان {expected} بايت، لكن الملف يحتوي على {actual}."
  },
  verifyIssueHashMismatch: {
    "zh-CN": "重新计算的内容哈希与清单记录不一致。",
    "en-US": "The recomputed content hash does not match the manifest.",
    "fr-FR": "Le hachage recalculé ne correspond pas au manifeste.",
    "ru-RU": "Пересчитанный хеш содержимого не совпадает с манифестом.",
    "ko-KR": "다시 계산한 콘텐츠 해시가 매니페스트와 일치하지 않습니다.",
    "ar-SA": "بصمة المحتوى المعاد حسابها لا تطابق البيان."
  },
  verifyIssueUnreadable: {
    "zh-CN": "读取文件或计算哈希时出错。",
    "en-US": "The file could not be read or hashed.",
    "fr-FR": "Impossible de lire ou de hacher le fichier.",
    "ru-RU": "Не удалось прочитать файл или вычислить хеш.",
    "ko-KR": "파일을 읽거나 해시를 계산하지 못했습니다.",
    "ar-SA": "تعذر قراءة الملف أو حساب بصمته."
  },
  verifyIssueUnsafePath: {
    "zh-CN": "清单中的路径不安全，已跳过此项。",
    "en-US": "The manifest path is unsafe and was skipped.",
    "fr-FR": "Le chemin du manifeste est dangereux et a été ignoré.",
    "ru-RU": "Путь в манифесте небезопасен и пропущен.",
    "ko-KR": "매니페스트 경로가 안전하지 않아 건너뛰었습니다.",
    "ar-SA": "مسار البيان غير آمن وتم تخطيه."
  },
  verifyIssueUnsupportedHash: {
    "zh-CN": "无法识别清单中的内容指纹算法。",
    "en-US": "The manifest's content fingerprint algorithm is not recognized.",
    "fr-FR": "L'algorithme d'empreinte du manifeste n'est pas reconnu.",
    "ru-RU": "Алгоритм отпечатка в манифесте не распознан.",
    "ko-KR": "매니페스트의 콘텐츠 지문 알고리즘을 인식할 수 없습니다.",
    "ar-SA": "خوارزمية بصمة المحتوى في البيان غير معروفة."
  },
  verifyIssueUnknownPath: {
    "zh-CN": "该路径不在所选快照清单中。",
    "en-US": "This path is not part of the selected snapshot manifest.",
    "fr-FR": "Ce chemin ne fait pas partie du manifeste sélectionné.",
    "ru-RU": "Этого пути нет в выбранном манифесте снимка.",
    "ko-KR": "이 경로는 선택한 스냅샷 매니페스트에 없습니다.",
    "ar-SA": "هذا المسار ليس ضمن بيان اللقطة المحدد."
  },
  notifyBackupComplete: {
    "zh-CN": "备份完成",
    "en-US": "Backup complete",
    "fr-FR": "Sauvegarde terminée",
    "ru-RU": "Резервное копирование завершено",
    "ko-KR": "백업 완료",
    "ar-SA": "اكتمل النسخ الاحتياطي"
  },
  notifyBackupWarnings: {
    "zh-CN": "备份完成，需要检查",
    "en-US": "Backup complete; review required",
    "fr-FR": "Sauvegarde terminée ; vérification requise",
    "ru-RU": "Копирование завершено; требуется проверка",
    "ko-KR": "백업 완료: 확인 필요",
    "ar-SA": "اكتمل النسخ الاحتياطي؛ يلزم المراجعة"
  },
  notifyBackupFailed: {
    "zh-CN": "备份失败",
    "en-US": "Backup failed",
    "fr-FR": "Échec de la sauvegarde",
    "ru-RU": "Ошибка резервного копирования",
    "ko-KR": "백업 실패",
    "ar-SA": "فشل النسخ الاحتياطي"
  },
  notifyRestoreComplete: {
    "zh-CN": "恢复完成",
    "en-US": "Restore complete",
    "fr-FR": "Restauration terminée",
    "ru-RU": "Восстановление завершено",
    "ko-KR": "복원 완료",
    "ar-SA": "اكتملت الاستعادة"
  },
  notifyRestoreWarnings: {
    "zh-CN": "恢复完成，需要检查",
    "en-US": "Restore complete; review required",
    "fr-FR": "Restauration terminée ; vérification requise",
    "ru-RU": "Восстановление завершено; требуется проверка",
    "ko-KR": "복원 완료: 확인 필요",
    "ar-SA": "اكتملت الاستعادة؛ يلزم المراجعة"
  },
  notifyRestoreFailed: {
    "zh-CN": "恢复失败",
    "en-US": "Restore failed",
    "fr-FR": "Échec de la restauration",
    "ru-RU": "Ошибка восстановления",
    "ko-KR": "복원 실패",
    "ar-SA": "فشلت الاستعادة"
  },
  notifyVerifyComplete: {
    "zh-CN": "验证完成，快照完好",
    "en-US": "Verification complete; snapshot intact",
    "fr-FR": "Vérification terminée ; instantané intact",
    "ru-RU": "Проверка завершена; снимок цел",
    "ko-KR": "검증 완료: 스냅샷 온전함",
    "ar-SA": "اكتمل التحقق؛ اللقطة سليمة"
  },
  notifyVerifyWarnings: {
    "zh-CN": "验证完成，发现异常",
    "en-US": "Verification complete; issues found",
    "fr-FR": "Vérification terminée ; problèmes détectés",
    "ru-RU": "Проверка завершена; найдены проблемы",
    "ko-KR": "검증 완료: 문제 발견",
    "ar-SA": "اكتمل التحقق؛ عُثر على مشكلات"
  },
  notifyVerifyFailed: {
    "zh-CN": "验证失败",
    "en-US": "Verification failed",
    "fr-FR": "Échec de la vérification",
    "ru-RU": "Ошибка проверки",
    "ko-KR": "검증 실패",
    "ar-SA": "فشل التحقق"
  },
  notifyBody: {
    "zh-CN": "{count} 个文件 · {size}",
    "en-US": "{count} files · {size}",
    "fr-FR": "{count} fichiers · {size}",
    "ru-RU": "Файлов: {count} · {size}",
    "ko-KR": "{count}개 파일 · {size}",
    "ar-SA": "{count} ملفات · {size}"
  },
  quitWhileBusyTitle: {
    "zh-CN": "任务正在进行",
    "en-US": "A job is running",
    "fr-FR": "Une tâche est en cours",
    "ru-RU": "Выполняется задача",
    "ko-KR": "작업이 실행 중입니다",
    "ar-SA": "هناك مهمة قيد التشغيل"
  },
  quitWhileBusyBody: {
    "zh-CN": "退出会中断当前任务。已完成的文件会保留，未完成的临时文件会被清理。",
    "en-US": "Quitting will interrupt the current job. Completed files are kept; unfinished temporary files are cleaned up.",
    "fr-FR": "Quitter va interrompre la tâche en cours. Les fichiers terminés sont conservés ; les fichiers temporaires inachevés sont nettoyés.",
    "ru-RU": "Выход прервёт текущую задачу. Завершённые файлы сохранятся, незавершённые временные файлы будут удалены.",
    "ko-KR": "종료하면 현재 작업이 중단됩니다. 완료된 파일은 유지되고 미완료 임시 파일은 정리됩니다.",
    "ar-SA": "الخروج سيقاطع المهمة الحالية. تُحفظ الملفات المكتملة وتُنظف الملفات المؤقتة غير المكتملة."
  },
  quitKeepRunning: {
    "zh-CN": "继续运行",
    "en-US": "Keep running",
    "fr-FR": "Continuer",
    "ru-RU": "Продолжить",
    "ko-KR": "계속 실행",
    "ar-SA": "متابعة التشغيل"
  },
  quitCancelAndExit: {
    "zh-CN": "取消任务并退出",
    "en-US": "Cancel job and quit",
    "fr-FR": "Annuler la tâche et quitter",
    "ru-RU": "Отменить задачу и выйти",
    "ko-KR": "작업 취소 후 종료",
    "ar-SA": "إلغاء المهمة والخروج"
  },
  progressRemotePreparing: progressMessages.remotePreparing,
  progressRemoteTransferring: progressMessages.remoteTransferring,
  progressRemoteComplete: progressMessages.remoteComplete,
  progressEta: progressMessages.eta,
  verifyAfterCopyWithHash: progressMessages.verifyAfterCopyWithHash,
  freeSpace: progressMessages.freeSpace,
  updateTitle: updateMessages.title,
  updateDescription: updateMessages.description,
  updateCurrentVersion: updateMessages.currentVersion,
  updateLastChecked: updateMessages.lastChecked,
  updateAutomatic: updateMessages.automatic,
  updateAutomaticHelp: updateMessages.automaticHelp,
  updateCheckNow: updateMessages.checkNow,
  updateChecking: updateMessages.checking,
  updateUpToDate: updateMessages.upToDate,
  updateAvailable: updateMessages.available,
  updateDownloadInstall: updateMessages.downloadInstall,
  updateLater: updateMessages.later,
  updateDownloading: updateMessages.downloading,
  updateInstalling: updateMessages.installing,
  updateFailed: updateMessages.failed,
  updateNotConfigured: updateMessages.notConfigured,
  updateTaskRunning: updateMessages.taskRunning
} as const;

export type UiMessageKey = keyof typeof messageCatalog;

const numberFormatters = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

function interpolate(template: string, params: MessageParams): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : `{${key}}`
  );
}

export function formatNumber(
  value: number,
  language: UiLanguage,
  options: Intl.NumberFormatOptions = {}
): string {
  const locale = localeTags[language];
  const key = `${locale}:${JSON.stringify(options)}`;
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatters.set(key, formatter);
  }
  return formatter.format(value);
}

export function translateMessage(
  language: UiLanguage,
  key: UiMessageKey,
  params: MessageParams = {}
): string {
  const localized = messageCatalog[key][language] as LocalizedMessage;
  const count = typeof params.count === "number" ? params.count : undefined;
  let template: string;
  if (typeof localized === "string") {
    template = localized;
  } else {
    const locale = localeTags[language];
    let rules = pluralRules.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(locale);
      pluralRules.set(locale, rules);
    }
    const category =
      count === undefined
        ? "other"
        : rules.select(count);
    template = localized[category] ?? localized.other;
  }
  const resolvedParams = {
    ...params,
    ...(count === undefined ? {} : { count: formatNumber(count, language) })
  };
  return interpolate(template, resolvedParams);
}

export function formatCount(
  language: UiLanguage,
  key:
    | "files"
    | "sourceFiles"
    | "sourceFolders"
    | "targets"
    | "records"
    | "runs"
    | "templates"
    | "streams"
    | "duplicateFiles"
    | "identicalFiles"
    | "items"
    | "verifiedFiles"
    | "destinationBackups"
    | "reusedFiles"
    | "addedFiles"
    | "modifiedFiles"
    | "deletedCandidates"
    | "hardLinks"
    | "reviewItems"
    | "frameSequence"
    | "snapshotCopies",
  count: number
): string {
  return translateMessage(language, key, { count });
}

export function formatWeekday(language: UiLanguage, weekday: number): string {
  const keys = [
    "weekdayMonday",
    "weekdayTuesday",
    "weekdayWednesday",
    "weekdayThursday",
    "weekdayFriday",
    "weekdaySaturday",
    "weekdaySunday"
  ] as const;
  return translateMessage(language, keys[Math.max(0, Math.min(6, weekday - 1))]);
}
