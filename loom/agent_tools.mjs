// Inspector extension schema and host-neutral router. Only expose this over a
// trusted channel. The host provides the three operations, never a page eval.
export const agentExtension = {
  id: 'agent', version: '1.0', commands: ['snapshot','query','act'],
  tools: [
    {
      command: 'snapshot', title: 'Read Loom controls', readOnly: true,
      description: 'List controls with their refs, labels, state and supported actions. Use agent_query for more choices or controls.',
      inputSchema: {type:'object', properties:{}, additionalProperties:false}
    },
    {
      command: 'query', title: 'Find Loom controls or items', readOnly: true,
      description: 'Search controls by label, section or kind. With within, search one control’s items. Use from for the next page.',
      inputSchema: {type:'object', additionalProperties:false, properties:{
        text:{type:'string'}, within:{type:'string'}, kind:{type:'string'},
        from:{type:'integer', minimum:0}, limit:{type:'integer', minimum:1, maximum:50}
      }}
    },
    {
      command:'act', title:'Operate Loom controls', readOnly:false,
      description:'Use the ref or unique label from the latest snapshot. setValue and setChecked take one argument. press takes none. Stops on first error. Earlier edits remain. Check completed steps before retrying.',
      inputSchema: {type:'object', additionalProperties:false, required:['steps'], properties:{
        steps:{type:'array', minItems:1, items:{type:'object', additionalProperties:false, required:['ref','action'],
          properties:{ref:{type:'string'}, action:{type:'string'}, args:{type:'array', items:{type:['string','boolean','number']}}}}}
      }}
    }
  ]
}

export async function agentReply(agent, request) {
  try {
    if (request.cmd === 'agent.snapshot') return {ok:true, controls:await agent.snapshot()}
    if (request.cmd === 'agent.query') {
      const {within,text,kind,from,limit} = request
      const result = await agent.query({within,text,kind,from,limit})
      return Array.isArray(result) ? {ok:true, controls:result} : {ok:false, error:result.error}
    }
    if (request.cmd === 'agent.act') {
      const result = await agent.act({steps:request.steps})
      return result.ok ? result : {ok:false, error:JSON.stringify(result)}
    }
    return {ok:false, error:'Unknown agent command.'}
  } catch (error) { return {ok:false, error:error.message} }
}
