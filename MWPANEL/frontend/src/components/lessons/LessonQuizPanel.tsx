import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Popconfirm,
  Progress,
  Radio,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FlagOutlined,
  FormOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import lessonsApi from '../../services/lessonsApi';
import { useAuth } from '../../hooks/useAuth';
import type {
  LessonQuizHotspot,
  LessonQuizOption,
  LessonQuizQuestion,
  LessonQuizQuestionType,
  LessonResourceQuiz,
} from '../../types/lessons';

const { Paragraph, Text, Title } = Typography;

export interface QuizPlaybackTelemetry {
  mediaWatchedSeconds: number;
  mediaDurationSeconds: number;
  pauseCount: number;
  seekForwardSeconds: number;
  focusLossCount: number;
  maxPlaybackRate: number;
}

interface Props {
  resourceId: string;
  taskId?: string;
  mediaStartedSignal?: number;
  getPlaybackTelemetry?: () => QuizPlaybackTelemetry;
}

type DraftQuestion = Omit<LessonQuizQuestion, 'id'> & { id: string };

const TYPE_LABELS: Record<LessonQuizQuestionType, string> = {
  single_choice: 'Una respuesta',
  multiple_choice: 'Varias respuestas',
  true_false: 'Verdadero o falso',
  fill_blank: 'Completar hueco',
  matching: 'Relacionar conceptos',
  ordering: 'Ordenar elementos',
  image_hotspot: 'Seleccionar en una imagen',
};

const uid = () => `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const option = (label: string): LessonQuizOption => ({ id: uid(), label });

function freshQuestion(type: LessonQuizQuestionType): DraftQuestion {
  const first = option('Opción 1');
  const second = option('Opción 2');
  const base: DraftQuestion = {
    id: uid(), type, prompt: '', options: {}, correctAnswer: '', points: 1,
    ignoreAccents: true, caseSensitive: false,
  };
  if (type === 'single_choice') return { ...base, options: { items: [first, second] }, correctAnswer: first.id };
  if (type === 'multiple_choice') return { ...base, options: { items: [first, second] }, correctAnswer: [first.id] };
  if (type === 'true_false') return { ...base, correctAnswer: true };
  if (type === 'fill_blank') return { ...base, correctAnswer: [] };
  if (type === 'ordering') return { ...base, options: { items: [first, second] }, correctAnswer: [first.id, second.id] };
  if (type === 'matching') {
    const left = option('Concepto 1'); const right = option('Relación 1');
    return { ...base, options: { left: [left], right: [right] }, correctAnswer: { [left.id]: right.id } };
  }
  return { ...base, options: { imageUrl: '', hotspots: [] }, correctAnswer: '' };
}

function QuizBuilder({ open, quiz, onClose, onSaved, resourceId }: {
  open: boolean; quiz?: LessonResourceQuiz | null; onClose: () => void; onSaved: () => void; resourceId: string;
}) {
  const [title, setTitle] = useState('Comprueba lo aprendido');
  const [instructions, setInstructions] = useState('Responde después de revisar el material.');
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(quiz?.title || 'Comprueba lo aprendido');
    setInstructions(quiz?.instructions || 'Responde después de revisar el material.');
    setQuestions(quiz?.questions?.map((question) => ({ ...question, correctAnswer: question.correctAnswer })) || [freshQuestion('single_choice')]);
  }, [open, quiz]);

  const update = (id: string, patch: Partial<DraftQuestion>) => setQuestions((current) => current.map((question) => question.id === id ? { ...question, ...patch } : question));
  const changeType = (question: DraftQuestion, type: LessonQuizQuestionType) => {
    const next = freshQuestion(type);
    update(question.id, { ...next, id: question.id, prompt: question.prompt, points: question.points });
  };
  const updateItems = (question: DraftQuestion, items: LessonQuizOption[]) => {
    const validIds = new Set(items.map((item) => item.id));
    let correctAnswer = question.correctAnswer;
    if (question.type === 'single_choice' && !validIds.has(String(correctAnswer))) correctAnswer = items[0]?.id || '';
    if (question.type === 'multiple_choice') correctAnswer = (Array.isArray(correctAnswer) ? correctAnswer : []).filter((id) => validIds.has(String(id)));
    if (question.type === 'ordering') correctAnswer = items.map((item) => item.id);
    update(question.id, { options: { ...question.options, items }, correctAnswer });
  };

  const save = async () => {
    if (!title.trim() || !questions.length || questions.some((question) => !question.prompt.trim())) {
      message.warning('Escribe el título y el enunciado de todas las preguntas'); return;
    }
    setSaving(true);
    try {
      const payload = { title, instructions, questions: questions.map(({ id: _draftId, ...question }) => question) };
      if (quiz?.id) await lessonsApi.quiz.update(quiz.id, payload);
      else await lessonsApi.quiz.create(resourceId, payload);
      message.success(quiz ? 'Cuestionario actualizado' : 'Cuestionario añadido al material');
      onSaved(); onClose();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo guardar el cuestionario');
    } finally { setSaving(false); }
  };

  const renderOptions = (question: DraftQuestion) => {
    if (question.type === 'true_false') return (
      <Radio.Group value={question.correctAnswer} onChange={(event) => update(question.id, { correctAnswer: event.target.value })}>
        <Radio value>Verdadero</Radio><Radio value={false}>Falso</Radio>
      </Radio.Group>
    );
    if (question.type === 'fill_blank') return (
      <>
        <Select mode="tags" style={{ width: '100%' }} placeholder="Respuestas aceptadas" value={Array.isArray(question.correctAnswer) ? question.correctAnswer as string[] : []} onChange={(value) => update(question.id, { correctAnswer: value })} />
        <Space wrap className="mt-3">
          <Checkbox checked={question.ignoreAccents} onChange={(event) => update(question.id, { ignoreAccents: event.target.checked })}>No contar tildes como error</Checkbox>
          <Checkbox checked={question.caseSensitive} onChange={(event) => update(question.id, { caseSensitive: event.target.checked })}>Distinguir mayúsculas</Checkbox>
        </Space>
      </>
    );
    if (question.type === 'matching') {
      const left = question.options.left || []; const right = question.options.right || [];
      const mapping = (question.correctAnswer || {}) as Record<string, string>;
      return <Space direction="vertical" style={{ width: '100%' }}>
        {left.map((item, index) => <Row gutter={8} key={item.id} align="middle">
          <Col xs={10}><Input value={item.label} onChange={(event) => update(question.id, { options: { ...question.options, left: left.map((value) => value.id === item.id ? { ...value, label: event.target.value } : value) } })} /></Col>
          <Col xs={4} className="text-center">con</Col>
          <Col xs={10}><Input value={right[index]?.label} onChange={(event) => {
            const rightItem = right[index]; if (!rightItem) return;
            update(question.id, { options: { ...question.options, right: right.map((value) => value.id === rightItem.id ? { ...value, label: event.target.value } : value) } });
          }} /></Col>
        </Row>)}
        <Button size="small" onClick={() => {
          const newLeft = option(`Concepto ${left.length + 1}`); const newRight = option(`Relación ${right.length + 1}`);
          update(question.id, { options: { ...question.options, left: [...left, newLeft], right: [...right, newRight] }, correctAnswer: { ...mapping, [newLeft.id]: newRight.id } });
        }}>Añadir pareja</Button>
      </Space>;
    }
    if (question.type === 'image_hotspot') {
      const hotspots = question.options.hotspots || [];
      return <Space direction="vertical" style={{ width: '100%' }}>
        <Input placeholder="Dirección de la imagen (https://…)" value={question.options.imageUrl} onChange={(event) => update(question.id, { options: { ...question.options, imageUrl: event.target.value } })} />
        {question.options.imageUrl && <div className="quiz-hotspot-editor" onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const hotspot: LessonQuizHotspot = { id: uid(), label: `Zona ${hotspots.length + 1}`, x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100, radius: 5 };
          update(question.id, { options: { ...question.options, hotspots: [...hotspots, hotspot] }, correctAnswer: question.correctAnswer || hotspot.id });
        }}>
          <img src={question.options.imageUrl} alt="Imagen para definir zonas" />
          {hotspots.map((spot) => <span key={spot.id} className="quiz-hotspot" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>{hotspots.indexOf(spot) + 1}</span>)}
        </div>}
        <Text type="secondary">Pulsa sobre la imagen para crear zonas. Después elige cuál es correcta.</Text>
        <Radio.Group value={question.correctAnswer} onChange={(event) => update(question.id, { correctAnswer: event.target.value })}>
          <Space direction="vertical">{hotspots.map((spot, index) => <Radio key={spot.id} value={spot.id}>Zona {index + 1}: {spot.label}</Radio>)}</Space>
        </Radio.Group>
      </Space>;
    }
    const items = question.options.items || [];
    return <Space direction="vertical" style={{ width: '100%' }}>
      {items.map((item, index) => <div key={item.id} className="flex items-center gap-2">
        {question.type === 'single_choice' && <Radio checked={question.correctAnswer === item.id} onChange={() => update(question.id, { correctAnswer: item.id })} />}
        {question.type === 'multiple_choice' && <Checkbox checked={(question.correctAnswer as string[] || []).includes(item.id)} onChange={(event) => {
          const selected = new Set(Array.isArray(question.correctAnswer) ? question.correctAnswer as string[] : []);
          event.target.checked ? selected.add(item.id) : selected.delete(item.id); update(question.id, { correctAnswer: [...selected] });
        }} />}
        {question.type === 'ordering' && <Text type="secondary">{index + 1}.</Text>}
        <Input value={item.label} onChange={(event) => updateItems(question, items.map((value) => value.id === item.id ? { ...value, label: event.target.value } : value))} />
        <Button danger type="text" icon={<DeleteOutlined />} aria-label="Quitar opción" onClick={() => updateItems(question, items.filter((value) => value.id !== item.id))} />
      </div>)}
      <Button size="small" onClick={() => updateItems(question, [...items, option(`Opción ${items.length + 1}`)])}>Añadir opción</Button>
      {question.type === 'ordering' && <Text type="secondary">El orden mostrado aquí es el orden correcto; al alumno se le presentará mezclado.</Text>}
    </Space>;
  };

  return <Modal open={open} onCancel={onClose} onOk={save} confirmLoading={saving} okText="Guardar cuestionario" width={820} className="lesson-quiz-builder" destroyOnClose>
    <Title level={4}>{quiz ? 'Editar cuestionario' : 'Nuevo cuestionario autocorregible'}</Title>
    <Alert className="mb-4" showIcon type="info" message="La plataforma corregirá las respuestas automáticamente" description="Las respuestas correctas no se mostrarán al alumnado hasta que haya enviado su único intento." />
    <Form layout="vertical">
      <Form.Item label="Título" required><Input value={title} onChange={(event) => setTitle(event.target.value)} /></Form.Item>
      <Form.Item label="Indicaciones"><Input.TextArea value={instructions} onChange={(event) => setInstructions(event.target.value)} autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
    </Form>
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {questions.map((question, index) => <Card key={question.id} size="small" title={`Pregunta ${index + 1}`} extra={<Button type="text" danger icon={<DeleteOutlined />} onClick={() => setQuestions((current) => current.filter((value) => value.id !== question.id))} />}>
        <Row gutter={[12, 8]}>
          <Col xs={24} md={15}><Input.TextArea aria-label={`Enunciado pregunta ${index + 1}`} value={question.prompt} placeholder="Escribe el enunciado" autoSize={{ minRows: 2 }} onChange={(event) => update(question.id, { prompt: event.target.value })} /></Col>
          <Col xs={16} md={6}><Select value={question.type} style={{ width: '100%' }} options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => changeType(question, value)} /></Col>
          <Col xs={8} md={3}><InputNumber min={0.25} max={1000} step={0.25} addonAfter="pt" value={question.points} onChange={(value) => update(question.id, { points: Number(value || 1) })} style={{ width: '100%' }} /></Col>
        </Row>
        <Divider className="my-3" />
        {renderOptions(question)}
        <Input.TextArea className="mt-3" placeholder="Explicación que se mostrará después de enviar (opcional)" value={question.explanation} onChange={(event) => update(question.id, { explanation: event.target.value })} autoSize />
      </Card>)}
      <Select placeholder="Añadir tipo de pregunta" value={undefined} style={{ width: '100%' }} suffixIcon={<PlusOutlined />} options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))} onChange={(type) => setQuestions((current) => [...current, freshQuestion(type)])} />
    </Space>
  </Modal>;
}

function StudentQuestion({ question, value, onChange, locked }: { question: LessonQuizQuestion; value: any; onChange: (value: any) => void; locked: boolean }) {
  const items = question.options.items || [];
  if (question.type === 'single_choice') return <Radio.Group disabled={locked} value={value} onChange={(event) => onChange(event.target.value)}><Space direction="vertical">{items.map((item) => <Radio key={item.id} value={item.id}>{item.label}</Radio>)}</Space></Radio.Group>;
  if (question.type === 'multiple_choice') return <Checkbox.Group disabled={locked} value={value || []} onChange={onChange}><Space direction="vertical">{items.map((item) => <Checkbox key={item.id} value={item.id}>{item.label}</Checkbox>)}</Space></Checkbox.Group>;
  if (question.type === 'true_false') return <Radio.Group disabled={locked} value={value} onChange={(event) => onChange(event.target.value)}><Radio value>Verdadero</Radio><Radio value={false}>Falso</Radio></Radio.Group>;
  if (question.type === 'fill_blank') return <Input disabled={locked} value={value || ''} onChange={(event) => onChange(event.target.value)} placeholder="Escribe tu respuesta" />;
  if (question.type === 'matching') {
    const right = question.options.right || [];
    return <Space direction="vertical" style={{ width: '100%' }}>{(question.options.left || []).map((left) => <Row key={left.id} gutter={8} align="middle"><Col xs={10}><Text>{left.label}</Text></Col><Col xs={14}><Select disabled={locked} value={value?.[left.id]} style={{ width: '100%' }} placeholder="Relacionar con…" options={right.map((item) => ({ value: item.id, label: item.label }))} onChange={(selected) => onChange({ ...(value || {}), [left.id]: selected })} /></Col></Row>)}</Space>;
  }
  if (question.type === 'ordering') {
    const ordered = Array.isArray(value) && value.length ? value : [...items].reverse().map((item) => item.id);
    const move = (index: number, direction: number) => { const next = [...ordered]; const target = index + direction; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; onChange(next); };
    return <List bordered dataSource={ordered} renderItem={(id, index) => <List.Item actions={locked ? [] : [<Button key="up" type="text" icon={<ArrowUpOutlined />} disabled={index === 0} onClick={() => move(index, -1)} />, <Button key="down" type="text" icon={<ArrowDownOutlined />} disabled={index === ordered.length - 1} onClick={() => move(index, 1)} />]}>{index + 1}. {items.find((item) => item.id === id)?.label}</List.Item>} />;
  }
  const hotspots = question.options.hotspots || [];
  return <div className="quiz-hotspot-editor quiz-hotspot-editor--student">
    <img src={question.options.imageUrl} alt="Imagen de la pregunta" />
    {hotspots.map((spot, index) => <button disabled={locked} type="button" key={spot.id} className={`quiz-hotspot ${value === spot.id ? 'is-selected' : ''}`} style={{ left: `${spot.x}%`, top: `${spot.y}%` }} onClick={() => onChange(spot.id)} aria-label={`Seleccionar zona ${index + 1}`}>{index + 1}</button>)}
  </div>;
}

export default function LessonQuizPanel({ resourceId, taskId, mediaStartedSignal, getPlaybackTelemetry }: Props) {
  const { user } = useAuth();
  const [quizzes, setQuizzes] = useState<LessonResourceQuiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<LessonResourceQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [started, setStarted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [results, setResults] = useState<any>(null);
  const quiz = quizzes[0];
  const isTeacher = user?.role === 'teacher' || user?.role === 'admin';

  const load = async () => {
    setLoading(true);
    try {
      const rows = await lessonsApi.quiz.list(resourceId, taskId);
      setQuizzes(rows);
      if (rows[0]?.attempt?.startedAt) setStarted(true);
      if (rows[0]?.attempt?.submittedAt) setResult({ quiz: rows[0], attempt: rows[0].attempt });
    } catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo cargar el cuestionario'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [resourceId, taskId]);

  useEffect(() => {
    if (!started || result) return;
    const listener = () => {
      if (document.hidden) {
        const telemetry = getPlaybackTelemetry?.();
        if (telemetry) telemetry.focusLossCount += 1;
      }
    };
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  }, [started, result, getPlaybackTelemetry]);

  useEffect(() => {
    if (!mediaStartedSignal || !quiz || !taskId || isTeacher || quiz.attempt?.submittedAt) return;
    lessonsApi.quiz.start(quiz.id, taskId, true).then(() => setStarted(true)).catch(() => undefined);
  }, [mediaStartedSignal, quiz?.id, taskId, isTeacher]);

  const begin = async () => {
    if (!quiz || !taskId) return;
    try { await lessonsApi.quiz.start(quiz.id, taskId, false); setStarted(true); }
    catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo comenzar'); }
  };
  const submit = () => Modal.confirm({
    title: '¿Enviar el cuestionario?',
    content: 'Una vez enviado no podrás modificar ninguna respuesta. La nota y el tiempo empleado se registrarán en el cuaderno.',
    okText: 'Enviar definitivamente', cancelText: 'Seguir revisando', centered: true,
    onOk: async () => {
      if (!quiz || !taskId) return;
      setSubmitting(true);
      try {
        const response = await lessonsApi.quiz.submit(quiz.id, taskId, answers, getPlaybackTelemetry?.() || {});
        setResult(response); await load(); message.success('Cuestionario enviado y corregido');
      } catch (error: any) { message.error(error?.response?.data?.message || 'No se pudo enviar'); }
      finally { setSubmitting(false); }
    },
  });

  const allAnswered = useMemo(() => !!quiz && quiz.questions.every((question) => {
    const value: any = answers[question.id];
    if (question.type === 'true_false') return typeof value === 'boolean';
    if (question.type === 'multiple_choice' || question.type === 'ordering') return Array.isArray(value) && value.length > 0;
    if (question.type === 'matching') return value && Object.keys(value).length === (question.options.left || []).length;
    return value !== undefined && value !== null && value !== '';
  }), [quiz, answers]);

  if (loading) return <div className="py-6 text-center"><Spin /></div>;
  if (!quiz && !isTeacher) return null;

  if (isTeacher) return <div className="lesson-quiz-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><Title level={4} className="mb-1"><FormOutlined /> Cuestionarios del material</Title><Text type="secondary">Autocorregibles y listos para enviarse como tarea.</Text></div>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); setBuilderOpen(true); }}>Nuevo cuestionario</Button>
    </div>
    {!quizzes.length ? <Empty className="my-6" image={Empty.PRESENTED_IMAGE_SIMPLE} description="Este material todavía no tiene cuestionario" /> : <List className="mt-4" dataSource={quizzes} renderItem={(item) => <List.Item actions={[
      <Button key="results" type="link" onClick={async () => setResults(await lessonsApi.quiz.results(item.id))}>Resultados</Button>,
      <Button key="edit" type="text" icon={<EditOutlined />} onClick={() => { setEditing(item); setBuilderOpen(true); }} />,
      <Popconfirm key="delete" title="¿Retirar este cuestionario?" onConfirm={async () => { await lessonsApi.quiz.archive(item.id); await load(); }}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>,
    ]}><List.Item.Meta title={item.title} description={`${item.questions.length} preguntas · ${item.questions.reduce((sum, question) => sum + Number(question.points), 0)} puntos`} /></List.Item>} />}
    <QuizBuilder open={builderOpen} quiz={editing} resourceId={resourceId} onClose={() => setBuilderOpen(false)} onSaved={load} />
    <Modal open={!!results} onCancel={() => setResults(null)} footer={null} width={760} title="Resultados del cuestionario">
      {results && <><Alert showIcon type="info" message="Indicadores técnicos, no acusaciones" description={results.notice} /><List className="mt-4" dataSource={results.attempts || []} locale={{ emptyText: 'Todavía no hay entregas' }} renderItem={(attempt: any) => <List.Item extra={<Tag color={attempt.anomalyFlags?.length ? 'orange' : 'green'}>{attempt.anomalyFlags?.length ? `${attempt.anomalyFlags.length} indicadores` : 'Sin incidencias técnicas'}</Tag>}><List.Item.Meta title={attempt.student.name} description={`${attempt.percentage ?? 0}% · ${attempt.durationSeconds ?? 0} s · ${attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString('es-ES') : 'En curso'}`} /></List.Item>} /></>}
    </Modal>
  </div>;

  if (quiz.requiresTask) return <Alert showIcon type="info" message="Cuestionario disponible como tarea" description="Tu profesor debe enviártelo como tarea para habilitar el único intento y registrar el resultado." />;
  const locked = !!result || !!quiz.attempt?.submittedAt;
  return <div className="lesson-quiz-panel">
    <Title level={4}>{quiz.title}</Title>
    {quiz.instructions && <Paragraph>{quiz.instructions}</Paragraph>}
    {!started && !locked ? <Alert showIcon type="warning" message="Un único intento" description={<><p>Cuando empieces se registrará el tiempo. Una vez enviado, no podrás cambiar las respuestas.</p><Button type="primary" onClick={begin}>Comenzar cuestionario</Button></>} /> : <>
      {locked && <Card className="mb-4"><Row gutter={16}><Col xs={12}><Statistic title="Resultado" value={Number(result?.attempt?.percentage ?? quiz.attempt?.percentage ?? 0)} suffix="%" /></Col><Col xs={12}><Progress type="circle" size={76} percent={Number(result?.attempt?.percentage ?? quiz.attempt?.percentage ?? 0)} /></Col></Row></Card>}
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        {quiz.questions.map((question, index) => {
          const breakdown = result?.breakdown?.find((item: any) => item.questionId === question.id);
          return <Card key={question.id} size="small" title={`${index + 1}. ${question.prompt}`} extra={<Tag>{question.points} pt</Tag>}>
            <StudentQuestion question={question} value={answers[question.id]} locked={locked} onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))} />
            {locked && breakdown && <Alert className="mt-3" showIcon type={breakdown.correct ? 'success' : 'error'} message={breakdown.correct ? 'Respuesta correcta' : 'Respuesta incorrecta'} description={question.explanation} />}
          </Card>;
        })}
      </Space>
      {!locked && <div className="sticky bottom-0 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm"><Space direction="vertical" style={{ width: '100%' }}><Text strong>Revisa antes de enviar: después no se podrá modificar.</Text><Button block type="primary" size="large" disabled={!allAnswered} loading={submitting} onClick={submit}>Enviar y corregir</Button></Space></div>}
    </>}
  </div>;
}
