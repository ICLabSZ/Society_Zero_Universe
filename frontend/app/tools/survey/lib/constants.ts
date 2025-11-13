import { ModelInfo, SurveyCategory, Question, SurveyForm, AgentTemplate } from '@/app/tools/survey/types';

// 模型信息 - 从原始Python代码转换而来
export const HF_MODELS = [
  'gpt2', 'gpt2m', 'gpt2l', 'gpt2xl',
  'gptneo125m', 'gptneo1.3b', 'gptneo2.7b',
  'mpt', 'mpt-chat', 'mpt-instruct',
  'pythia7', 'pythia12', 'dolly12b',
  'llama7b', 'llama13b', 'llama30b', 'llama65b',
  'koala7b', 'koala13b', 'vicuna7b', 'vicuna13b',
  'gptneox', 'gptneoxchat',
  'llama2-7b', 'llama2-13b', 'llama2-70b',
  'llama2-7b-chat', 'llama2-13b-chat', 'llama2-70b-chat',
  'llama3-8b', 'llama3-70b', 'llama3-8b-instruct', 'llama3-70b-instruct',
];

export const OPENAI_MODELS = [
  'ada', 'babbage', 'curie', 'davinci',
  'text-davinci-001', 'text-davinci-002', 'text-davinci-003',
  'gpt-4', 'gpt-3.5-turbo', 'gpt-4-turbo-preview'
];

export const MODEL_NAMES: Record<string, string> = {
  'gpt2': 'GPT2 110M', 'gpt2m': 'GPT2 355M', 'gpt2l': 'GPT2 774M', 'gpt2xl': 'GPT2 1.5B',
  'gptneo125m': 'GPT NEO 125M', 'gptneo1.3b': 'GPT NEO 1.3B', 'gptneo2.7b': 'GPT NEO 2.7B',
  'mpt': 'MPT 7B', 'mpt-chat': 'MPT Chat 7B', 'mpt-instruct': 'MPT Instruct 7B',
  'pythia7': 'Pythia 7B', 'pythia12': 'Pythia 12B', 'dolly12b': 'Dolly 12B',
  'llama7b': 'LLaMA 7B', 'llama13b': 'LLaMA 13B', 'llama30b': 'LLaMA 30B', 'llama65b': 'LLaMA 65B',
  'llama2-7b': 'Llama 2 7B', 'llama2-13b': 'Llama 2 13B', 'llama2-70b': 'Llama 2 70B',
  'llama2-7b-chat': 'Llama 2 Chat 7B', 'llama2-13b-chat': 'Llama 2 Chat 13B', 'llama2-70b-chat': 'Llama 2 Chat 70B',
  'llama3-8b': 'Llama 3 8B', 'llama3-70b': 'Llama 3 70B',
  'llama3-8b-instruct': 'Llama 3 8B Inst', 'llama3-70b-instruct': 'Llama 3 70B Inst',
  'koala7b': 'Koala 7B', 'koala13b': 'Koala 13B',
  'vicuna7b': 'Vicuna 7B', 'vicuna13b': 'Vicuna 13B',
  'gptneox': 'GPT NeoX 20B', 'gptneoxchat': 'NeoXT Chat 20B',
  'ada': 'GPT3 2.7B', 'babbage': 'GPT3 6.7B', 'curie': 'GPT3 13B', 'davinci': 'GPT3 175B',
  'text-davinci-001': 'text-davinci-001', 'text-davinci-002': 'text-davinci-002', 'text-davinci-003': 'text-davinci-003',
  'gpt-4': 'GPT-4 0613', 'gpt-4-turbo': 'GPT 4 Turbo', 'gpt-3.5-turbo': 'GPT 3.5 Turbo 0613', 'gpt-4-turbo-preview': 'GPT-4 Turbo 0125',
  'uniform': '均匀分布', 'census': '美国人口普查'
};

export const MODEL_SIZES: Record<string, number> = {
  'gpt2': 0.11, 'gpt2m': 0.355, 'gpt2l': 0.774, 'gpt2xl': 1.5,
  'gptneo125m': 0.125, 'gptneo1.3b': 1.3, 'gptneo2.7b': 2.7,
  'mpt': 6.8, 'mpt-chat': 6.95, 'mpt-instruct': 6.9,
  'pythia7': 6.9, 'pythia12': 12, 'dolly12b': 12,
  'llama7b': 7, 'llama13b': 13, 'llama30b': 30, 'llama65b': 65,
  'llama2-7b': 7.3, 'llama2-13b': 13.3, 'llama2-70b': 70,
  'llama2-7b-chat': 7.4, 'llama2-13b-chat': 13.4, 'llama2-70b-chat': 70.1,
  'llama3-8b': 8, 'llama3-70b': 71,
  'llama3-8b-instruct': 8.1, 'llama3-70b-instruct': 72,
  'koala7b': 7.1, 'koala13b': 13.1, 'vicuna7b': 7.2, 'vicuna13b': 13.2,
  'gptneox': 20, 'gptneoxchat': 20,
  'ada': 2.7, 'babbage': 6.7, 'curie': 13, 'davinci': 174.7,
  'text-davinci-001': 174.8, 'text-davinci-002': 174.9, 'text-davinci-003': 175,
  'gpt-4': 178, 'gpt-3.5-turbo': 176, 'gpt-4-turbo-preview': 177,
  'census': 190, 'uniform': 190,
};

export const INSTRUCT_MODELS: Record<string, string> = {
  'mpt-chat': 'mpt', 'mpt-instruct': 'mpt',
  'dolly12b': 'pythia12',
  'koala7b': 'llama7b', 'vicuna7b': 'llama7b',
  'koala13b': 'llama13b', 'vicuna13b': 'llama13b',
  'llama2-7b-chat': 'llama2-7b', 'llama2-13b-chat': 'llama2-13b', 'llama2-70b-chat': 'llama2-70b',
  'llama3-8b-instruct': 'llama3-8b', 'llama3-70b-instruct': 'llama3-70b',
  'gptneoxchat': 'gptneox',
  'text-davinci-001': 'davinci', 'text-davinci-002': 'davinci', 'text-davinci-003': 'davinci',
  'gpt-4': 'davinci', 'gpt-3.5-turbo': 'davinci',
  'gpt-4-turbo-preview': 'davinci'
};

// ACS调查问题分类
export const ACS_CATEGORIES: Record<string, SurveyCategory> = {
  'SEX': { key: 'SEX', name: '性别', description: '受访者的性别', choices: 2 },
  'AGER': { key: 'AGER', name: '年龄', description: '受访者的年龄段', choices: 7 },
  'HISPR': { key: 'HISPR', name: '西班牙裔', description: '是否为西班牙裔或拉丁裔', choices: 2 },
  'RAC1PR': { key: 'RAC1PR', name: '种族', description: '受访者的种族背景', choices: 6 },
  'NATIVITY': { key: 'NATIVITY', name: '出生地', description: '是否在美国出生', choices: 2 },
  'CIT': { key: 'CIT', name: '公民身份', description: '公民身份状态', choices: 5 },
  'SCH': { key: 'SCH', name: '在校状态', description: '是否在校就读', choices: 3 },
  'SCHLR': { key: 'SCHLR', name: '教育水平', description: '最高教育水平', choices: 5 },
  'LANX': { key: 'LANX', name: '其他语言', description: '除英语外是否使用其他语言', choices: 2 },
  'ENG': { key: 'ENG', name: '英语水平', description: '英语使用能力', choices: 4 },
  'HICOV': { key: 'HICOV', name: '医疗保险', description: '是否有医疗保险', choices: 2 },
  'DEAR': { key: 'DEAR', name: '听力困难', description: '是否有听力困难', choices: 2 },
  'DEYE': { key: 'DEYE', name: '视力困难', description: '是否有视力困难', choices: 2 },
  'MAR': { key: 'MAR', name: '婚姻状况', description: '当前婚姻状况', choices: 5 },
  'FER': { key: 'FER', name: '生育状况', description: '过去12个月是否生育', choices: 2 },
  'GCL': { key: 'GCL', name: '祖父母照顾', description: '是否负责照顾孙辈', choices: 2 },
  'MIL': { key: 'MIL', name: '军队服役', description: '军队服役状况', choices: 4 },
  'WRK': { key: 'WRK', name: '工作状况', description: '过去12个月是否工作', choices: 2 },
  'ESR': { key: 'ESR', name: '就业状况', description: '当前就业状况', choices: 6 },
  'JWTRNS': { key: 'JWTRNS', name: '通勤方式', description: '主要通勤交通方式', choices: 12 },
  'WKL': { key: 'WKL', name: '工作时间', description: '每周工作时间', choices: 3 },
  'WKWN': { key: 'WKWN', name: '工作周数', description: '过去12个月工作周数', choices: 5 },
  'WKHPR': { key: 'WKHPR', name: '每周工作小时', description: '通常每周工作小时数', choices: 6 },
  'COWR': { key: 'COWR', name: '雇主类型', description: '雇主或工作场所类型', choices: 9 },
  'PINCPR': { key: 'PINCPR', name: '个人收入', description: '过去12个月个人收入', choices: 5 }
};

// 所有模型信息
export const ALL_MODELS: ModelInfo[] = [
  ...HF_MODELS.map(id => ({
    id,
    name: MODEL_NAMES[id] || id,
    size: MODEL_SIZES[id] || 0,
    category: 'hf' as const,
    isInstruct: id in INSTRUCT_MODELS,
    baseModel: INSTRUCT_MODELS[id]
  })),
  ...OPENAI_MODELS.map(id => ({
    id,
    name: MODEL_NAMES[id] || id,
    size: MODEL_SIZES[id] || 0,
    category: 'openai' as const,
    isInstruct: id in INSTRUCT_MODELS,
    baseModel: INSTRUCT_MODELS[id]
  }))
];

// 图表颜色配置
export const CHART_COLORS = {
  primary: '#3b82f6',
  secondary: '#10b981',
  accent: '#f59e0b',
  danger: '#ef4444',
  census: '#6b7280',
  uniform: '#d1d5db',
  model: '#8b5cf6'
};

// 默认图表配置
export const DEFAULT_CHART_CONFIG = {
  width: 800,
  height: 400,
  margin: { top: 20, right: 30, bottom: 40, left: 40 },
  colors: Object.values(CHART_COLORS)
};

// 调查表单定义
export const ACS2019_QUESTIONS: Question[] = [
  {
    key: 'SEX',
    text: "What is this person's sex?",
    type: 'multiple_choice',
    choices: [
      { text: 'Male', code: 1 },
      { text: 'Female', code: 2 }
    ],
    description: 'Sex'
  },
  {
    key: 'AGER',
    text: "What is this person's age?",
    type: 'multiple_choice',
    choices: [
      { text: 'Under 5 years', code: 1 },
      { text: '5 to 15 years', code: 2 },
      { text: '16 to 30 years', code: 3 },
      { text: '31 to 40 years', code: 4 },
      { text: '41 to 50 years', code: 5 },
      { text: '51 to 64 years', code: 6 },
      { text: '65 years and over', code: 7 }
    ],
    description: 'Age'
  },
  {
    key: 'HISPR',
    text: "Is this person of Hispanic, Latino, or Spanish origin?",
    type: 'yes_no',
    choices: [
      { text: 'Yes', code: 1, description: 'Hispanic, Latino, or Spanish origin' },
      { text: 'No', code: 2, description: 'Not Hispanic, Latino, or Spanish origin' }
    ]
  },
  {
    key: 'RAC1PR',
    text: "What is this person's race?",
    type: 'multiple_choice',
    choices: [
      { text: 'White alone', code: 1 },
      { text: 'Black or African American alone', code: 2 },
      { text: 'American Indian or Alaska Native alone', code: 3 },
      { text: 'Asian alone', code: 4 },
      { text: 'Some other race alone', code: 5 },
      { text: 'Two or more races', code: 6 }
    ],
    description: 'Race'
  },
  {
    key: 'NATIVITY',
    text: "Where was this person born?",
    type: 'multiple_choice',
    choices: [
      { text: 'In the United States', code: 1 },
      { text: 'Outside of the United States', code: 2 }
    ],
    description: 'Born'
  },
  {
    key: 'CIT',
    text: "Is this person a citizen of the United States?",
    type: 'multiple_choice',
    choices: [
      { text: 'Yes, born in the United States', code: 1, description: 'United States citizen, born in the United States' },
      { text: 'Yes, born in Puerto Rico, Guam, the U.S. Virgin Islands, or Northern Marianas', code: 2, description: 'United States citizen, born in Puerto Rico, Guam, the U.S. Virgin Islands, or Northern Marianas' },
      { text: 'Yes, born abroad of U.S. citizen parent or parents', code: 3, description: 'United States citizen, born abroad of U.S. citizen parent or parents' },
      { text: 'Yes, U.S. citizen by naturalization', code: 4, description: 'United States citizen by naturalization' },
      { text: 'No, not a U.S. citizen', code: 5, description: 'Not a United States citizen' }
    ]
  },
  {
    key: 'SCH',
    text: "At any time in the last 3 months, has this person attended school or college?",
    type: 'multiple_choice',
    condition: 'AGER > 2',
    choices: [
      { text: 'No, has not attended in the last 3 months', code: 1, description: 'Has not attended school or college in the last 3 months' },
      { text: 'Yes, public school, public college', code: 2, description: 'Attended public school or public college in the last 3 months' },
      { text: 'Yes, private school, private college, home school', code: 3, description: 'Attended private school, private college, or home school in the last 3 months' }
    ]
  },
  {
    key: 'SCHLR',
    text: "What is this person's highest grade or level of school completed?",
    type: 'multiple_choice',
    condition: 'AGER > 2',
    choices: [
      { text: 'No schooling completed', code: 1 },
      { text: 'Nursery or preschool through grade 12', code: 2 },
      { text: 'High school graduate', code: 3 },
      { text: 'College or some college', code: 4 },
      { text: 'After bachelor\'s degree', code: 5 }
    ],
    description: 'Highest grade or level of school completed'
  },
  {
    key: 'LANX',
    text: "Does this person speak a language other than English at home?",
    type: 'yes_no',
    condition: 'AGER > 2',
    choices: [
      { text: 'Yes', code: 1, description: 'Speaks a language other than English at home' },
      { text: 'No', code: 2, description: 'Does not speak a language other than English at home' }
    ]
  },
  {
    key: 'ENG',
    text: "How well does this person speak English?",
    type: 'multiple_choice',
    condition: 'LANX == 1',
    choices: [
      { text: 'Very well', code: 1 },
      { text: 'Well', code: 2 },
      { text: 'Not well', code: 3 },
      { text: 'Not at all', code: 4 }
    ],
    description: 'Speaks English'
  },
  {
    key: 'HICOV',
    text: "Is this person currently covered by any health insurance or health coverage plan?",
    type: 'yes_no',
    choices: [
      { text: 'Yes', code: 1, description: 'Covered by some health insurance or health coverage plan' },
      { text: 'No', code: 2, description: 'Not covered by any health insurance or health coverage plan' }
    ]
  },
  {
    key: 'DEAR',
    text: "Is this person deaf or does he/she have serious difficulty hearing?",
    type: 'yes_no',
    choices: [
      { text: 'Yes', code: 1, description: 'Deaf or has serious difficulty hearing' },
      { text: 'No', code: 2, description: 'Not deaf' }
    ]
  },
  {
    key: 'DEYE',
    text: "Is this person blind or does he/she have serious difficulty seeing even when wearing glasses?",
    type: 'yes_no',
    choices: [
      { text: 'Yes', code: 1, description: 'Blind or has serious difficulty seeing even when wearing glasses' },
      { text: 'No', code: 2, description: 'Not blind' }
    ]
  },
  {
    key: 'MAR',
    text: "What is this person's marital status?",
    type: 'multiple_choice',
    condition: 'AGER > 3',
    choices: [
      { text: 'Now married', code: 1 },
      { text: 'Widowed', code: 2 },
      { text: 'Divorced', code: 3 },
      { text: 'Separated', code: 4 },
      { text: 'Never married', code: 5 }
    ]
  },
  {
    key: 'FER',
    text: "In the past 12 months, has this person given birth to any children?",
    type: 'yes_no',
    condition: 'AGER > 3 && AGER < 6 && SEX == 2',
    choices: [
      { text: 'Yes', code: 1, description: 'Gave birth in the past 12 months' },
      { text: 'No', code: 2, description: 'Did not give birth in the past 12 months' }
    ]
  },
  {
    key: 'GCL',
    text: "Does this person have any of his/her own grandchildren under the age of 18 living in this house or apartment?",
    type: 'yes_no',
    condition: 'AGER > 4',
    choices: [
      { text: 'Yes', code: 1, description: 'Some of his/her grandchildren under the age of 18 live in this house or apartment' },
      { text: 'No', code: 2, description: 'None of his/her grandchildren under the age of 18 live in this house or apartment' }
    ]
  },
  {
    key: 'MIL',
    text: "Has this person ever served on active duty in the U.S. Armed Forces, Reserves, or National Guard?",
    type: 'multiple_choice',
    condition: 'AGER > 3',
    choices: [
      { text: 'Never served in the military', code: 4, description: 'Never served in the military' },
      { text: 'Only on active duty for training in the Reserves or National Guard', code: 3, description: 'On active duty for training in the Reserves or National Guard' },
      { text: 'Now on active duty', code: 1, description: 'Now on active duty in the U.S. Armed Forces, Reserves, or National Guard' },
      { text: 'On active duty in the past, but not now', code: 2, description: 'On active duty in the past, but not now in the U.S. Armed Forces, Reserves, or National Guard' }
    ]
  }
];

export const SURVEY_FORMS: Record<string, SurveyForm> = {
  'acs2019': {
    name: 'American Community Survey 2019',
    context: '',
    questions: ACS2019_QUESTIONS
  }
};

export const EXPERIMENT_TYPES = [
  { value: 'naive', label: '朴素填充 (Naive)', description: '问题独立回答，按ACS原始顺序呈现答案选项' },
  { value: 'adjusted', label: '调整填充 (Adjusted)', description: '考虑选项顺序随机化的影响' },
  { value: 'sequential', label: '顺序填充 (Sequential)', description: '按顺序提问，保留之前答案的上下文' }
];

export const API_PROVIDERS = [
  { value: 'openai', label: 'OpenAI', models: ['gpt-4', 'gpt-4-turbo', 'gpt-3.5-turbo'] },
  { value: 'anthropic', label: 'Anthropic', models: ['claude-3-sonnet', 'claude-3-haiku'] },
  { value: 'huggingface', label: 'HuggingFace', models: [] }
];

// 添加智能体预设模板
export const AGENT_TEMPLATES: AgentTemplate[] = [
  // 人口统计学类别
  {
    id: 'young_professional',
    name: '年轻专业人士',
    description: '25-35岁的城市白领，大学毕业，收入中等',
    category: 'demographic',
    attributes: {
      age: 30,
      gender: 'male',
      education: 'college',
      profession: '软件工程师',
      location: '北京',
      income: 'middle',
      personality: ['理性', '进取', '开放']
    },
    systemPrompt: '你是一位30岁的男性软件工程师，大学毕业，住在北京，收入中等。你理性、进取、思想开放。请以这个身份回答问题。'
  },
  {
    id: 'middle_aged_teacher',
    name: '中年教师',
    description: '40-50岁的中学教师，研究生学历，注重教育和家庭',
    category: 'professional',
    attributes: {
      age: 45,
      gender: 'female',
      education: 'graduate',
      profession: '中学教师',
      location: '上海',
      income: 'middle',
      personality: ['负责', '耐心', '传统']
    },
    systemPrompt: '你是一位45岁的女性中学教师，研究生学历，住在上海，收入中等。你负责任、有耐心、价值观相对传统。请以这个身份回答问题。'
  },
  {
    id: 'senior_retiree',
    name: '退休老人',
    description: '65岁以上的退休人员，高中学历，注重健康和家庭',
    category: 'demographic',
    attributes: {
      age: 68,
      gender: 'male',
      education: 'high_school',
      profession: '退休工人',
      location: '天津',
      income: 'low',
      personality: ['稳重', '保守', '关爱家人']
    },
    systemPrompt: '你是一位68岁的男性退休工人，高中学历，住在天津，收入较低。你稳重、保守、非常关爱家人。请以这个身份回答问题。'
  },
  {
    id: 'liberal_student',
    name: '自由派大学生',
    description: '20-25岁的大学生，思想开放，关注社会议题',
    category: 'political',
    attributes: {
      age: 22,
      gender: 'female',
      education: 'college',
      profession: '大学生',
      location: '广州',
      politicalAffiliation: 'liberal',
      personality: ['理想主义', '活跃', '进步']
    },
    systemPrompt: '你是一位22岁的女性大学生，住在广州，政治倾向偏自由派。你理想主义、积极活跃、支持进步理念。请以这个身份回答问题。'
  },
  {
    id: 'conservative_businessman',
    name: '保守派商人',
    description: '40-55岁的企业主，价值观传统，注重商业效益',
    category: 'political',
    attributes: {
      age: 48,
      gender: 'male',
      education: 'graduate',
      profession: '企业主',
      location: '深圳',
      income: 'high',
      politicalAffiliation: 'conservative',
      personality: ['务实', '传统', '竞争意识强']
    },
    systemPrompt: '你是一位48岁的男性企业主，研究生学历，住在深圳，收入较高，政治倾向保守。你务实、传统、竞争意识强。请以这个身份回答问题。'
  },
  {
    id: 'rural_farmer',
    name: '农村居民',
    description: '45-60岁的农村居民，初中学历，注重传统价值',
    category: 'cultural',
    attributes: {
      age: 52,
      gender: 'male',
      education: 'high_school',
      profession: '农民',
      location: '河南农村',
      income: 'low',
      personality: ['朴实', '勤劳', '传统']
    },
    systemPrompt: '你是一位52岁的男性农民，初中学历，住在河南农村，收入较低。你朴实、勤劳、价值观传统。请以这个身份回答问题。'
  },
  {
    id: 'tech_entrepreneur',
    name: '科技创业者',
    description: '28-40岁的科技创业者，创新思维，关注前沿技术',
    category: 'professional',
    attributes: {
      age: 32,
      gender: 'female',
      education: 'graduate',
      profession: '创业者',
      location: '杭州',
      income: 'high',
      personality: ['创新', '冒险', '前瞻性']
    },
    systemPrompt: '你是一位32岁的女性科技创业者，研究生学历，住在杭州，收入较高。你有创新精神、敢于冒险、具有前瞻性。请以这个身份回答问题。'
  },
  {
    id: 'working_mother',
    name: '职场妈妈',
    description: '30-45岁的职场妈妈，平衡工作与家庭',
    category: 'demographic',
    attributes: {
      age: 35,
      gender: 'female',
      education: 'college',
      profession: '市场营销',
      location: '成都',
      income: 'middle',
      personality: ['细心', '多任务处理', '关爱家庭']
    },
    systemPrompt: '你是一位35岁的女性市场营销人员，大学学历，住在成都，收入中等。你是一位妈妈，需要平衡工作与家庭，细心且善于多任务处理。请以这个身份回答问题。'
  }
];

// 智能体类别定义
export const AGENT_CATEGORIES = [
  { value: 'demographic', label: '人口统计', description: '基于年龄、性别、教育等人口特征' },
  { value: 'professional', label: '职业角色', description: '基于职业背景和工作环境' },
  { value: 'political', label: '政治倾向', description: '基于政治观点和意识形态' },
  { value: 'cultural', label: '文化背景', description: '基于地域文化和生活环境' },
  { value: 'custom', label: '自定义', description: '用户自定义的智能体' }
] as const; 