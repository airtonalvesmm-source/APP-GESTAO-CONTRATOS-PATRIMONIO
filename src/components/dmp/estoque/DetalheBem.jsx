import React, { useState, useMemo, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { fmtData, fmtQ, norm } from "@/lib/dmp-utils";
import { caminhoDepartamento } from "@/lib/departamentos";
import { Modal, Btn, Plaqueta, Vazio, Pill, inputCls, textareaCls } from "../ui";
import { Desenho } from "../Desenho";
import { Check, X, LogOut, Trash2, Bookmark } from "lucide-react";
import SaidaSelecionados from "./SaidaSelecionados";
import FormReserva from "./FormReserva";
import { excluirBens } from "@/lib/excluir-bem";
import { reservadoPorItem } from "@/lib/reservas-utils";
import DetalheReserva from "./DetalheReserva";

export default function DetalheBem({ benId, data, isAdmin, refresh, onBemSalvo, onClose }) {
  const { catalog, contratos, departamentos, bens, movimentacoes, reservas } = data;
  const b = catalog.find(x => x.id === benId);
  const [sel, setSel] = useState(null);
  const [editVal, setEditVal] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [selSaida, setSelSaida] = useState(new Set());
  const [saidaAberta, setSaidaAberta] = useState(false);
  const [reservaAberta, setReservaAberta] = useState(false);
  const [reservaDetalhe, setReservaDetalhe] = useState(null);

  const unidades = useMemo(() => (bens || []).filter(u => u.benId === benId).slice().sort((a, c) => norm(a.placa).localeCompare(c.placa, "pt-BR", { numeric: true })), [bens, benId]);
  const unidadesEstoque = useMemo(() => unidades.filter(u => u.situacao === "em estoque"), [unidades]);
  const movs = useMemo(() => {
    const ids = new Set(unidades.map(u => u.placa));
    return (movimentacoes || []).filter(m => ids.has(m.bemId)).slice().sort((a, c) => String(c.data || "").localeCompare(String(a.data || "")));
  }, [movimentacoes, unidades]);

  useEffect(() => {
    const u = unidades.find(x => x.id === sel);
    setEditVal(u ? String(u.placa) : "");
  }, [sel, unidades]);

  async function salvarPlaca(u) {
    const v = String(editVal ?? "").trim();
    if (!v) return alert("Informe a placa.");
    if (!/^\d+$/.test(v)) return alert("A placa deve conter apenas números.");
    if ((bens || []).some(x => x.id !== u.id && String(x.placa) === v)) return alert(`Já existe um bem com a placa ${v}.`);
    if (v === String(u.placa)) { setSel(null); return; }
    setSalvando(true);
    let aviso = "";
    try {
      await base44.entities.BemPatrimonial.update(u.id, { placa: v });
      // Sincroniza somente as entradas desta placa, usando os dados já carregados (sem nova listagem)
      const temEntrada = (movimentacoes || []).some(m => m.tipo === "entrada" && String(m.bemId) === String(u.placa));
      if (temEntrada) {
        try {
          await base44.entities.MovimentacaoEstoque.updateMany(
            { bemId: String(u.placa), tipo: "entrada" },
            { $set: { bemId: v } }
          );
        } catch (e) {
          aviso = "A placa foi salva, mas o histórico de movimentação não pôde ser atualizado: " + (e?.message || e);
        }
      }
      onBemSalvo?.({ ...u, placa: v }, u.placa);
      setSel(null);
      if (aviso) alert(aviso);
    } catch (e) {
      alert("Erro ao salvar a placa: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  async function excluirUnidade(u) {
    const transf = u.situacao === "transferido";
    const msg = transf
      ? `Excluir DEFINITIVAMENTE a unidade de placa ${u.placa}?\n\nAtenção: esta unidade já foi transferida a um departamento — o registro de destino e o histórico de movimentação também serão removidos.`
      : `Excluir DEFINITIVAMENTE a unidade de placa ${u.placa}?\n\nA movimentação de entrada associada também será removida.`;
    if (!confirm(msg)) return;
    await excluirBens([u.id], bens);
    setSelSaida(new Set());
    if (sel === u.id) setSel(null);
    if (refresh) await refresh();
  }

  async function excluirSelecionados() {
    const alvos = unidades.filter(u => selSaida.has(u.id));
    if (!alvos.length) return;
    const msg = `Excluir DEFINITIVAMENTE ${alvos.length} unidade(s) selecionada(s)?\n\nAs movimentações de entrada associadas também serão removidas.`;
    if (!confirm(msg)) return;
    await excluirBens(alvos.map(u => u.id), bens);
    setSelSaida(new Set());
    if (refresh) await refresh();
  }

  if (!b) return <Modal titulo="Bem não encontrado" onClose={onClose}><Vazio titulo="Item removido" texto="Este item não existe mais no catálogo." /></Modal>;

  const disp = unidades.filter(u => u.situacao === "em estoque").length;
  const reservado = reservadoPorItem(reservas, benId);
  const livre = Math.max(0, disp - reservado);
  const reservasDoItem = (reservas || []).filter(r => r.benId === benId && r.situacao === "ativa")
    .slice().sort((a, c) => String(c.data || "").localeCompare(String(a.data || "")));

  function toggleSaida(id) {
    setSelSaida(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function limparSaida() { setSelSaida(new Set()); }
  const selecionadosSaida = unidades.filter(u => selSaida.has(u.id));

  return (
    <Modal sobre={b.categoria} titulo={b.objeto} onClose={onClose}
      footer={<Btn variant="forte" onClick={onClose}>Fechar</Btn>}>
      <div className="grid gap-5 md:grid-cols-[290px_minmax(0,1fr)]">
        <div>
          <div className="aspect-[4/3] border border-slate-300 rounded-sm overflow-hidden bg-[repeating-linear-gradient(45deg,#F4F6F2_0_6px,#EDF0EB_6px_12px)] flex items-center justify-center text-stone-500">
            {b.imagem ? <img src={b.imagem} alt={b.objeto} className="w-full h-full object-cover" /> : <Desenho arte={b.arte} />}
          </div>
          <div className="mt-3">
            <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500 mb-2">Identificação</h4>
            <Plaqueta pdm={b.pdm} catmat={b.catmat} />
            <div className="flex gap-2 flex-wrap mt-2">
              <span className="inline-flex items-center font-mono text-[9.5px] tracking-wider uppercase px-2 py-0.5 rounded-sm border border-slate-300 bg-slate-50 text-slate-600">Unidade: {b.unidade}</span>
              {b.subcategoria && <span className="inline-flex items-center font-mono text-[9.5px] tracking-wider uppercase px-2 py-0.5 rounded-sm border border-amber-300 bg-amber-50 text-amber-800">{b.subcategoria}</span>}
            </div>
          </div>
          <div className="mt-4">
            <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500 mb-2">Resumo do estoque</h4>
            <div className="flex gap-2 flex-wrap">
              <Pill tipo={livre > 0 ? "ok" : "neutro"}>{livre} livre</Pill>
              <Pill tipo={reservado > 0 ? "aviso" : "neutro"}>{reservado} reservado{reservado === 1 ? "" : "s"}</Pill>
              <Pill tipo={unidades.length - disp > 0 ? "aviso" : "neutro"}>{unidades.length - disp} transferido{unidades.length - disp === 1 ? "" : "s"}</Pill>
              <Pill tipo="neutro">{unidades.length} total</Pill>
            </div>
            {livre > 0 && (
              <button onClick={() => setReservaAberta(true)} disabled={departamentos.length === 0}
                className="mt-2 inline-flex items-center gap-1.5 border border-amber-700 bg-amber-50 text-amber-800 rounded-sm px-3 py-1.5 font-sans font-semibold text-[12px] hover:bg-amber-100 cursor-pointer disabled:opacity-50">
                <Bookmark className="w-3.5 h-3.5" />Reservar {livre} unidade(s)
              </button>
            )}
            {reservasDoItem.length > 0 && (
              <ul className="mt-2 border border-amber-200 rounded-sm divide-y divide-amber-100 bg-amber-50/40">
                {reservasDoItem.map(r => {
                  const d = departamentos.find(x => x.id === r.departamentoId);
                  return (
                    <li key={r.id}>
                      <button type="button" onClick={() => setReservaDetalhe(r)} title="Ver dados da reserva"
                        className="w-full px-2.5 py-1.5 flex gap-2 items-center text-[11.5px] text-left hover:bg-amber-100/70 transition-colors cursor-pointer">
                        <Bookmark className="w-3 h-3 text-amber-700 flex-none" />
                        <span className="font-mono font-semibold text-amber-800">{r.quantidade} un.</span>
                        <span className="font-sans text-slate-700 truncate">→ {d ? caminhoDepartamento(d, departamentos) : "—"}</span>
                        <span className="font-mono text-slate-500 ml-auto">{fmtData(r.data)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        <div>
          <div className="mb-5">
            <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500 mb-2">Aplicação</h4>
            <p className="border-l-[3px] border-amber-700 bg-amber-50/60 px-3 py-2.5 text-sm text-amber-900 rounded-r-sm">{b.aplicacao}</p>
          </div>
          <div className="mb-5">
            <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500 mb-2">Especificação técnica</h4>
            <p className="font-sans text-[13.5px] text-slate-700 whitespace-pre-wrap leading-relaxed">{b.descricao || "—"}</p>
          </div>
          <div className="mb-5">
            <div className="flex items-baseline gap-3 flex-wrap mb-2">
              <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500">Unidades patrimoniadas</h4>
              {selSaida.size > 0 && (
                <div className="ml-auto flex gap-2">
                  <button onClick={excluirSelecionados} disabled={salvando}
                    className="inline-flex items-center gap-1.5 border border-red-600 bg-white text-red-700 rounded-sm px-3 py-1.5 font-sans font-semibold text-[12px] hover:bg-red-50 cursor-pointer disabled:opacity-50">
                    <Trash2 className="w-3.5 h-3.5" />Excluir {selSaida.size}
                  </button>
                  <button onClick={() => setSaidaAberta(true)} className="inline-flex items-center gap-1.5 border border-amber-700 bg-amber-700 text-white rounded-sm px-3 py-1.5 font-sans font-semibold text-[12px] hover:bg-amber-800 cursor-pointer">
                    <LogOut className="w-3.5 h-3.5" />Dar saída de {selSaida.size}
                  </button>
                </div>
              )}
            </div>
            {unidadesEstoque.length > 0 && <p className="font-sans text-[11.5px] text-slate-500 mb-2">Somente as unidades em estoque são listadas. Marque-as para dar saída, ou clique na placa para editá-la.</p>}
            {unidadesEstoque.length === 0 ? (
              <Vazio titulo="Sem unidades em estoque" texto="Todas as unidades deste tipo já foram transferidas aos departamentos." />
            ) : (
              <div className="overflow-x-auto border border-slate-300 rounded-sm">
                <table className="w-full border-collapse text-[13px] min-w-[760px]">
                  <thead><tr className="bg-stone-50">
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-2.5 py-2 w-8"></th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Placa</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Contrato</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Nota fiscal</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Emissão</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Situação</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2">Destino</th>
                    <th className="text-left font-sans text-[9.5px] tracking-widest uppercase text-slate-500 px-3 py-2 w-10">Excluir</th>
                  </tr></thead>
                  <tbody>
                    {unidadesEstoque.map(u => {
                      const c = contratos.find(x => x.id === u.contratoId) || {};
                      const d = departamentos.find(x => x.id === u.departamentoId);
                      const emEstoque = u.situacao === "em estoque";
                      const on = selSaida.has(u.id);
                      return (
                        <tr key={u.id} className={`border-t border-slate-100 ${emEstoque ? "cursor-pointer hover:bg-stone-50" : ""} ${on ? "bg-amber-50/60" : ""}`}
                          onClick={emEstoque && sel !== u.id ? () => toggleSaida(u.id) : undefined}>
                          <td className="px-2.5 py-2 text-center" onClick={e => e.stopPropagation()}>
                            {emEstoque ? (
                              <button onClick={() => toggleSaida(u.id)} className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${on ? "bg-amber-700 border-amber-700 text-white" : "bg-white border-slate-400"}`}>
                                {on && <Check className="w-3 h-3" />}
                              </button>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-800">
                            {sel === u.id ? (
                              <div className="flex gap-1 items-center" onClick={e => e.stopPropagation()}>
                                <input autoFocus type="text" inputMode="numeric" className={`${inputCls} w-24`} value={editVal} disabled={salvando}
                                  onChange={e => setEditVal(e.target.value.replace(/\D/g, ""))}
                                  onKeyDown={e => { if (e.key === "Enter") salvarPlaca(u); if (e.key === "Escape") setSel(null); }} />
                                <button onClick={() => salvarPlaca(u)} disabled={salvando} className="text-emerald-700 hover:text-emerald-800 disabled:opacity-50" title="Salvar placa"><Check className="w-4 h-4" /></button>
                                <button onClick={() => setSel(null)} disabled={salvando} className="text-slate-400 hover:text-slate-600 disabled:opacity-50" title="Cancelar"><X className="w-4 h-4" /></button>
                              </div>
                            ) : (
                              <button onClick={(e) => { e.stopPropagation(); setSel(s => s === u.id ? null : u.id); }} className="text-left hover:underline decoration-dotted">{u.placa}</button>
                            )}
                          </td>
                          <td className="px-3 py-2 font-sans text-[12.5px]">{c.numero || "—"}</td>
                          <td className="px-3 py-2 font-sans text-[12.5px]">{u.numeroNF || "—"}</td>
                          <td className="px-3 py-2 font-mono text-[12px]">{fmtData(u.dataNF)}</td>
                          <td className="px-3 py-2"><Pill tipo={emEstoque ? "ok" : "neutro"}>{u.situacao}</Pill></td>
                          <td className="px-3 py-2 font-sans text-[12.5px]">{d ? caminhoDepartamento(d, departamentos) : "—"}</td>
                          <td className="px-3 py-2 text-center" onClick={e => e.stopPropagation()}>
                            {isAdmin && sel !== u.id ? (
                              <button onClick={() => excluirUnidade(u)} disabled={salvando}
                                title={emEstoque ? "Excluir unidade" : "Excluir unidade (já transferida)"}
                                className="text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-sm p-1 transition-colors disabled:opacity-40">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : <span className="text-slate-300">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {movs.length > 0 && (
            <div>
              <h4 className="font-sans text-[10.5px] font-bold tracking-widest uppercase text-slate-500 mb-2">Histórico de movimentações</h4>
              <ul className="border border-slate-300 rounded-sm divide-y divide-slate-100">
                {movs.map((m, i) => {
                  const d = departamentos.find(x => x.id === m.departamentoId);
                  return (
                    <li key={i} className="px-3 py-2 flex gap-3 items-center flex-wrap text-[12.5px]">
                      <Pill tipo={m.tipo === "entrada" ? "ok" : "aviso"}>{m.tipo}</Pill>
                      <span className="font-mono text-slate-700">Placa {m.bemId}</span>
                      <span className="font-mono text-slate-500">{fmtData(m.data)}</span>
                      {d && <span className="font-sans text-slate-600">→ {d.sigla ? d.sigla + " — " : ""}{d.nome}</span>}
                      {m.observacao && <span className="font-sans text-slate-500 italic">{m.observacao}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
      {saidaAberta && (
        <SaidaSelecionados
          unidades={selecionadosSaida}
          departamentos={departamentos}
          refresh={async () => { limparSaida(); if (refresh) await refresh(); }}
          onClose={() => setSaidaAberta(false)}
        />
      )}
      {reservaAberta && (
        <FormReserva data={data} refresh={refresh} onClose={() => setReservaAberta(false)} benIdFixo={benId} />
      )}
      {reservaDetalhe && (
        <DetalheReserva reserva={reservaDetalhe} data={data} onClose={() => setReservaDetalhe(null)} />
      )}
    </Modal>
  );
}