'use strict';

export default {
  // get star rate of given notes
  getStarRating(notes, keys, time_scale) {
    // constants
    const strain_step = 400 * time_scale, weight_decay_base = 0.9, individual_decay_base = 0.125, overall_decay_base = 0.3, star_scaling_factor = 0.018;

    if(notes == null || notes.length == 0) return 0;

    const held_until = new Array(keys).fill(0);
    let individual_strains = new Array(keys).fill(0);
    let overall_strain = 1;

    let strain_table = [], max_strain = 0, interval_end_time = strain_step;

    // The first note's stored state is all zeros + overall 1, and its hold
    // timer is not updated until the second note.
    const first_note = notes[0];
    if(first_note.startTime > interval_end_time) {
      const steps = Math.ceil((first_note.startTime - interval_end_time) / strain_step);
      if(steps > 1000) {
        interval_end_time += steps * strain_step;
      } else {
        for(let s = 0; s < steps; s++) interval_end_time += strain_step;
      }
    }
    let first_strain = individual_strains[first_note.key] + overall_strain;
    if(first_strain > max_strain) max_strain = first_strain;

    let previous_note = first_note;
    let previous_start = first_note.startTime;
    let previous_key = first_note.key;

    for(let index = 1; index < notes.length; index++) {
      const note = notes[index];
      while(note.startTime > interval_end_time) {
        const elapsed = (interval_end_time - previous_start) / 1000;
        if(elapsed > 700) {
          if(max_strain > 0) strain_table.push(max_strain);
          const steps = Math.ceil((note.startTime - interval_end_time) / strain_step);
          if(steps > 1000) {
            interval_end_time += steps * strain_step;
          } else {
            for(let s = 0; s < steps; s++) interval_end_time += strain_step;
          }
          max_strain = 0;
          break;
        }
        if(max_strain > 0) strain_table.push(max_strain);
        max_strain = individual_strains[previous_key] * (individual_decay_base ** elapsed) +
          overall_strain * (overall_decay_base ** elapsed);
        interval_end_time += strain_step;
      }

      const time_elapsed = (note.startTime - previous_note.startTime) / time_scale / 1000;
      const individual_decay = individual_decay_base ** time_elapsed;
      const overall_decay = overall_decay_base ** time_elapsed;
      let hold_factor = 1, hold_addition = 0;

      const next_individual = new Array(keys);
      for(let i = 0; i < keys; i++) {
        if(note.startTime < held_until[i] && note.endTime > held_until[i]) {
          hold_addition = 1;
        } else if(note.endTime == held_until[i]) {
          hold_addition = 0;
        } else if(note.endTime < held_until[i]) {
          hold_factor = 1.25;
        }
        next_individual[i] = individual_strains[i] * individual_decay;
      }
      held_until[note.key] = note.endTime;

      next_individual[note.key] += 2 * hold_factor;
      overall_strain = overall_strain * overall_decay + (1 + hold_addition) * hold_factor;
      individual_strains = next_individual;

      const strain = individual_strains[note.key] + overall_strain;
      if(strain > max_strain) max_strain = strain;

      previous_note = note;
      previous_start = note.startTime;
      previous_key = note.key;
    }

    let difficulty = 0, weight = 1;
    strain_table.sort((x, y) => y - x);
    for(let i = 0; i < strain_table.length; i++) {
      difficulty += strain_table[i] * weight;
      weight *= weight_decay_base;
    }
    return difficulty * star_scaling_factor;
  }
}
