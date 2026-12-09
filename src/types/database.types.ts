export type QuizRunStatus =
  | "LOBBY"
  | "QUESTION_OPEN"
  | "REVEALED"
  | "LEADERBOARD"
  | "FINISHED";

export type QuizMode = "NORMAL" | "GROUP" | "TEAM" | "SOLO" | "MATH_GAME";
export type MathSubgame =
  | "BASEBALL"
  | "DEVILS_PLAN"
  | "CUBE_SPATIAL"
  | "MATH_TOWER";
export type GroupStatus = "DRAFTING" | "SUBMITTED" | "CONFIRMED";
export type BaseballRoundStatus =
  | "TURN_ACTIVE"
  | "ROUND_FINISHED"
  | "GAME_FINISHED";
export type DevilsPlanRoundStatus =
  | "OPEN"
  | "CLAIMED"
  | "ROUND_FINISHED"
  | "GAME_FINISHED";
export type DevilsPlanAttemptResult = "CORRECT" | "WRONG" | "TIMEOUT";
export type CubeMode = "MAX" | "MIN";
export type CubeRoundStatus =
  | "OPEN"
  | "CLAIMED"
  | "ROUND_FINISHED"
  | "GAME_FINISHED";
export type CubeAttemptResult = "CORRECT" | "WRONG" | "TIMEOUT";
export type MathTowerRoundStatus = "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";
export type MathTowerAttemptResult = "CORRECT" | "WRONG";
export type MathTowerBlock = {
  operator: "+" | "-" | "*" | "/";
  number: number;
};

export interface Database {
  public: {
    Tables: {
      quizzes: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          mode: QuizMode;
          math_subgame: MathSubgame | null;
          math_game_team_mode: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          title: string;
          mode?: QuizMode;
          math_subgame?: MathSubgame | null;
          math_game_team_mode?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          title?: string;
          mode?: QuizMode;
          math_subgame?: MathSubgame | null;
          math_game_team_mode?: boolean;
          created_at?: string;
          updated_at?: string;
        };
      };
      questions: {
        Row: {
          id: string;
          quiz_id: string;
          order_index: number;
          question_text: string;
          time_limit_seconds: number;
          max_points: number;
          min_points: number;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          order_index: number;
          question_text: string;
          time_limit_seconds: number;
          max_points?: number;
          min_points?: number;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          order_index?: number;
          question_text?: string;
          time_limit_seconds?: number;
          max_points?: number;
          min_points?: number;
        };
      };
      options: {
        Row: {
          id: string;
          question_id: string;
          order_index: number;
          option_text: string;
        };
        Insert: {
          id?: string;
          question_id: string;
          order_index: number;
          option_text: string;
        };
        Update: {
          id?: string;
          question_id?: string;
          order_index?: number;
          option_text?: string;
        };
      };
      // Server-only: no client-facing SELECT/INSERT/UPDATE ever reaches this
      // table (RLS has zero policies). Typed here only for the admin
      // (service-role) client's internal use in later stages.
      question_answer_keys: {
        Row: {
          question_id: string;
          correct_option_id: string;
        };
        Insert: {
          question_id: string;
          correct_option_id: string;
        };
        Update: {
          question_id?: string;
          correct_option_id?: string;
        };
      };
      rooms: {
        Row: {
          id: string;
          owner_id: string;
          quiz_id: string;
          public_join_code: string;
          active_run_id: string | null;
          created_at: string;
          closed_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          quiz_id: string;
          public_join_code: string;
          active_run_id?: string | null;
          created_at?: string;
          closed_at?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          quiz_id?: string;
          public_join_code?: string;
          active_run_id?: string | null;
          created_at?: string;
          closed_at?: string | null;
        };
      };
      quiz_runs: {
        Row: {
          id: string;
          room_id: string;
          run_number: number;
          status: QuizRunStatus;
          current_question_index: number;
          started_at: string | null;
          finished_at: string | null;
          state_version: number;
          team_mode: boolean;
        };
        Insert: {
          id?: string;
          room_id: string;
          run_number: number;
          status?: QuizRunStatus;
          current_question_index?: number;
          started_at?: string | null;
          finished_at?: string | null;
          state_version?: number;
          team_mode?: boolean;
        };
        Update: {
          id?: string;
          room_id?: string;
          run_number?: number;
          status?: QuizRunStatus;
          current_question_index?: number;
          started_at?: string | null;
          finished_at?: string | null;
          state_version?: number;
          team_mode?: boolean;
        };
      };
      run_questions: {
        Row: {
          id: string;
          run_id: string;
          source_question_id: string | null;
          source_group_id: string | null;
          order_index: number;
          question_text: string;
          time_limit_seconds: number;
          max_points: number;
          min_points: number;
        };
        Insert: {
          id?: string;
          run_id: string;
          source_question_id?: string | null;
          source_group_id?: string | null;
          order_index: number;
          question_text: string;
          time_limit_seconds: number;
          max_points?: number;
          min_points?: number;
        };
        Update: {
          id?: string;
          run_id?: string;
          source_question_id?: string | null;
          source_group_id?: string | null;
          order_index?: number;
          question_text?: string;
          time_limit_seconds?: number;
          max_points?: number;
          min_points?: number;
        };
      };
      run_options: {
        Row: {
          id: string;
          run_question_id: string;
          order_index: number;
          option_text: string;
        };
        Insert: {
          id?: string;
          run_question_id: string;
          order_index: number;
          option_text: string;
        };
        Update: {
          id?: string;
          run_question_id?: string;
          order_index?: number;
          option_text?: string;
        };
      };
      // Server-only, see question_answer_keys note above.
      run_answer_keys: {
        Row: {
          run_question_id: string;
          correct_option_id: string;
        };
        Insert: {
          run_question_id: string;
          correct_option_id: string;
        };
        Update: {
          run_question_id?: string;
          correct_option_id?: string;
        };
      };
      run_question_states: {
        Row: {
          id: string;
          run_id: string;
          run_question_id: string;
          opened_at: string | null;
          closes_at: string | null;
          closed_at: string | null;
        };
        Insert: {
          id?: string;
          run_id: string;
          run_question_id: string;
          opened_at?: string | null;
          closes_at?: string | null;
          closed_at?: string | null;
        };
        Update: {
          id?: string;
          run_id?: string;
          run_question_id?: string;
          opened_at?: string | null;
          closes_at?: string | null;
          closed_at?: string | null;
        };
      };
      participants: {
        Row: {
          id: string;
          run_id: string;
          nickname: string;
          joined_at: string;
          last_seen_at: string;
          participant_session_id: string;
          last_reaction_at: string | null;
          group_id: string | null;
          pin_attempt_count: number;
          pin_locked_until: string | null;
          seat_number: number | null;
          removed_at: string | null;
          removed_reason: string | null;
        };
        Insert: {
          id?: string;
          run_id: string;
          nickname: string;
          joined_at?: string;
          last_seen_at?: string;
          participant_session_id?: string;
          last_reaction_at?: string | null;
          group_id?: string | null;
          pin_attempt_count?: number;
          pin_locked_until?: string | null;
          seat_number?: number | null;
          removed_at?: string | null;
          removed_reason?: string | null;
        };
        Update: {
          id?: string;
          run_id?: string;
          nickname?: string;
          joined_at?: string;
          last_seen_at?: string;
          participant_session_id?: string;
          last_reaction_at?: string | null;
          group_id?: string | null;
          pin_attempt_count?: number;
          pin_locked_until?: string | null;
          seat_number?: number | null;
          removed_at?: string | null;
          removed_reason?: string | null;
        };
      };
      reactions: {
        Row: {
          id: string;
          seq: number;
          run_id: string;
          participant_id: string;
          emoji: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          seq?: number;
          run_id: string;
          participant_id: string;
          emoji: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          seq?: number;
          run_id?: string;
          participant_id?: string;
          emoji?: string;
          created_at?: string;
        };
      };
      answers: {
        Row: {
          id: string;
          run_id: string;
          participant_id: string;
          run_question_id: string;
          selected_option_id: string;
          submitted_at: string;
          is_correct: boolean;
          awarded_points: number;
        };
        Insert: {
          id?: string;
          run_id: string;
          participant_id: string;
          run_question_id: string;
          selected_option_id: string;
          submitted_at?: string;
          is_correct: boolean;
          awarded_points?: number;
        };
        Update: {
          id?: string;
          run_id?: string;
          participant_id?: string;
          run_question_id?: string;
          selected_option_id?: string;
          submitted_at?: string;
          is_correct?: boolean;
          awarded_points?: number;
        };
      };
      // Group mode -- see the project plan for design rationale.
      groups: {
        Row: {
          id: string;
          run_id: string;
          name: string;
          pin: string;
          status: GroupStatus;
          status_version: number;
          member_snapshot: { participantId: string; nickname: string }[] | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          name: string;
          pin: string;
          status?: GroupStatus;
          status_version?: number;
          member_snapshot?: { participantId: string; nickname: string }[] | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          name?: string;
          pin?: string;
          status?: GroupStatus;
          status_version?: number;
          member_snapshot?: { participantId: string; nickname: string }[] | null;
          created_at?: string;
        };
      };
      // Server-only: zero RLS policies, same posture as question_answer_keys
      // -- before game start, no participant-facing path may expose
      // another group's question content.
      group_question_slots: {
        Row: {
          id: string;
          group_id: string;
          slot_index: number;
          question_text: string;
          options: { tempId: string; optionText: string }[];
          correct_option_temp_id: string | null;
          last_edited_by_participant_id: string | null;
          last_edited_at: string | null;
          presenter_comment: string | null;
          presenter_edited: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          slot_index: number;
          question_text?: string;
          options?: { tempId: string; optionText: string }[];
          correct_option_temp_id?: string | null;
          last_edited_by_participant_id?: string | null;
          last_edited_at?: string | null;
          presenter_comment?: string | null;
          presenter_edited?: boolean;
          updated_at?: string;
        };
        Update: {
          id?: string;
          group_id?: string;
          slot_index?: number;
          question_text?: string;
          options?: { tempId: string; optionText: string }[];
          correct_option_temp_id?: string | null;
          last_edited_by_participant_id?: string | null;
          last_edited_at?: string | null;
          presenter_comment?: string | null;
          presenter_edited?: boolean;
          updated_at?: string;
        };
      };
      // Server-only, same posture as group_question_slots above.
      group_question_locks: {
        Row: {
          id: string;
          slot_id: string;
          holder_participant_id: string;
          acquired_at: string;
          heartbeat_at: string;
          expires_at: string;
          lock_version: number;
        };
        Insert: {
          id?: string;
          slot_id: string;
          holder_participant_id: string;
          acquired_at?: string;
          heartbeat_at?: string;
          expires_at: string;
          lock_version?: number;
        };
        Update: {
          id?: string;
          slot_id?: string;
          holder_participant_id?: string;
          acquired_at?: string;
          heartbeat_at?: string;
          expires_at?: string;
          lock_version?: number;
        };
      };
      group_mode_settings: {
        Row: {
          run_id: string;
          topic: string;
          questions_per_group: number;
          time_limit_seconds: number;
          group_count: number;
          options_count: number;
          max_points: number;
          min_points: number;
        };
        Insert: {
          run_id: string;
          topic: string;
          questions_per_group: number;
          time_limit_seconds: number;
          group_count: number;
          options_count?: number;
          max_points?: number;
          min_points?: number;
        };
        Update: {
          run_id?: string;
          topic?: string;
          questions_per_group?: number;
          time_limit_seconds?: number;
          group_count?: number;
          options_count?: number;
          max_points?: number;
          min_points?: number;
        };
      };
      solo_mode_settings: {
        Row: {
          run_id: string;
          topic: string;
          questions_per_person: number;
          time_limit_seconds: number;
          options_count: number;
          max_points: number;
          min_points: number;
        };
        Insert: {
          run_id: string;
          topic: string;
          questions_per_person: number;
          time_limit_seconds: number;
          options_count?: number;
          max_points?: number;
          min_points?: number;
        };
        Update: {
          run_id?: string;
          topic?: string;
          questions_per_person?: number;
          time_limit_seconds?: number;
          options_count?: number;
          max_points?: number;
          min_points?: number;
        };
      };
      group_status_history: {
        Row: {
          id: string;
          group_id: string;
          actor: "MEMBER" | "PRESENTER";
          actor_participant_id: string | null;
          from_status: string;
          to_status: string;
          comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          actor: "MEMBER" | "PRESENTER";
          actor_participant_id?: string | null;
          from_status: string;
          to_status: string;
          comment?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          group_id?: string;
          actor?: "MEMBER" | "PRESENTER";
          actor_participant_id?: string | null;
          from_status?: string;
          to_status?: string;
          comment?: string | null;
          created_at?: string;
        };
      };
      group_slot_edit_events: {
        Row: {
          id: string;
          slot_id: string;
          edited_by: "MEMBER" | "PRESENTER";
          editor_participant_id: string | null;
          before_snapshot: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          after_snapshot: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          created_at: string;
        };
        Insert: {
          id?: string;
          slot_id: string;
          edited_by: "MEMBER" | "PRESENTER";
          editor_participant_id?: string | null;
          before_snapshot: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          after_snapshot: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          created_at?: string;
        };
        Update: {
          id?: string;
          slot_id?: string;
          edited_by?: "MEMBER" | "PRESENTER";
          editor_participant_id?: string | null;
          before_snapshot?: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          after_snapshot?: { questionText: string; options: { tempId: string; optionText: string }[]; correctOptionTempId: string };
          created_at?: string;
        };
      };
      baseball_settings: {
        Row: {
          run_id: string;
          digit_count: number;
          round_count: number;
          time_limit_seconds: number;
          created_at: string;
        };
        Insert: {
          run_id: string;
          digit_count: number;
          round_count: number;
          time_limit_seconds?: number;
          created_at?: string;
        };
        Update: {
          run_id?: string;
          digit_count?: number;
          round_count?: number;
          time_limit_seconds?: number;
          created_at?: string;
        };
      };
      // Server-only, same isolation rationale as question_answer_keys above.
      baseball_round_answers: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          answer: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          answer: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          answer?: string;
        };
      };
      baseball_game_state: {
        Row: {
          run_id: string;
          current_round_index: number;
          round_status: BaseballRoundStatus;
          current_turn_participant_id: string | null;
          turn_claimed_at: string | null;
          turn_expires_at: string | null;
          status_version: number;
          updated_at: string;
        };
        Insert: {
          run_id: string;
          current_round_index?: number;
          round_status?: BaseballRoundStatus;
          current_turn_participant_id?: string | null;
          turn_claimed_at?: string | null;
          turn_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
        Update: {
          run_id?: string;
          current_round_index?: number;
          round_status?: BaseballRoundStatus;
          current_turn_participant_id?: string | null;
          turn_claimed_at?: string | null;
          turn_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
      };
      baseball_guesses: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          guess: string | null;
          strikes: number;
          balls: number;
          outs: number;
          is_timeout: boolean;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          guess?: string | null;
          strikes?: number;
          balls?: number;
          outs?: number;
          is_timeout?: boolean;
          submitted_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          participant_id?: string;
          guess?: string | null;
          strikes?: number;
          balls?: number;
          outs?: number;
          is_timeout?: boolean;
          submitted_at?: string;
        };
      };
      baseball_round_results: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          winner_participant_id: string | null;
          finished_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          winner_participant_id?: string | null;
          finished_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          winner_participant_id?: string | null;
          finished_at?: string;
        };
      };
      devils_plan_settings: {
        Row: {
          run_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
          created_at: string;
        };
        Insert: {
          run_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
        Update: {
          run_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
      };
      devils_plan_rounds: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          terms: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          terms: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          terms?: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number?: number;
          created_at?: string;
        };
      };
      // Server-only, same isolation rationale as baseball_round_answers above.
      devils_plan_round_answers: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          display_expression: string;
          cell_index_options: number[][];
          consumed_at: string | null;
          consumed_by_participant_id: string | null;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          display_expression: string;
          cell_index_options: number[][];
          consumed_at?: string | null;
          consumed_by_participant_id?: string | null;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          display_expression?: string;
          cell_index_options?: number[][];
          consumed_at?: string | null;
          consumed_by_participant_id?: string | null;
        };
      };
      devils_plan_game_state: {
        Row: {
          run_id: string;
          current_round_index: number;
          round_status: DevilsPlanRoundStatus;
          holder_participant_id: string | null;
          claimed_at: string | null;
          claim_expires_at: string | null;
          status_version: number;
          updated_at: string;
        };
        Insert: {
          run_id: string;
          current_round_index?: number;
          round_status?: DevilsPlanRoundStatus;
          holder_participant_id?: string | null;
          claimed_at?: string | null;
          claim_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
        Update: {
          run_id?: string;
          current_round_index?: number;
          round_status?: DevilsPlanRoundStatus;
          holder_participant_id?: string | null;
          claimed_at?: string | null;
          claim_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
      };
      // Server-only, same isolation rationale as group_question_locks above.
      devils_plan_attempt_locks: {
        Row: {
          id: string;
          run_id: string;
          holder_participant_id: string;
          round_index: number;
          acquired_at: string;
          expires_at: string;
          lock_version: number;
        };
        Insert: {
          id?: string;
          run_id: string;
          holder_participant_id: string;
          round_index: number;
          acquired_at?: string;
          expires_at: string;
          lock_version?: number;
        };
        Update: {
          id?: string;
          run_id?: string;
          holder_participant_id?: string;
          round_index?: number;
          acquired_at?: string;
          expires_at?: string;
          lock_version?: number;
        };
      };
      devils_plan_attempts: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          cell_indices: number[];
          display_expression: string;
          result: DevilsPlanAttemptResult;
          points_delta: number;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          cell_indices: number[];
          display_expression: string;
          result: DevilsPlanAttemptResult;
          points_delta: number;
          submitted_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          participant_id?: string;
          cell_indices?: number[];
          display_expression?: string;
          result?: DevilsPlanAttemptResult;
          points_delta?: number;
          submitted_at?: string;
        };
      };
      cube_settings: {
        Row: {
          run_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
          created_at: string;
        };
        Insert: {
          run_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
        Update: {
          run_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
      };
      cube_rounds: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          mode: CubeMode;
          front_view: number[][];
          side_view: number[][];
          top_view: number[][];
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          mode: CubeMode;
          front_view: number[][];
          side_view: number[][];
          top_view: number[][];
          created_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          mode?: CubeMode;
          front_view?: number[][];
          side_view?: number[][];
          top_view?: number[][];
          created_at?: string;
        };
      };
      // Server-only, same isolation rationale as devils_plan_round_answers above.
      cube_round_secrets: {
        Row: {
          run_id: string;
          round_index: number;
          correct_answer: number;
        };
        Insert: {
          run_id: string;
          round_index: number;
          correct_answer: number;
        };
        Update: {
          run_id?: string;
          round_index?: number;
          correct_answer?: number;
        };
      };
      cube_game_state: {
        Row: {
          run_id: string;
          current_round_index: number;
          round_status: CubeRoundStatus;
          holder_participant_id: string | null;
          claimed_at: string | null;
          claim_expires_at: string | null;
          status_version: number;
          updated_at: string;
        };
        Insert: {
          run_id: string;
          current_round_index?: number;
          round_status?: CubeRoundStatus;
          holder_participant_id?: string | null;
          claimed_at?: string | null;
          claim_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
        Update: {
          run_id?: string;
          current_round_index?: number;
          round_status?: CubeRoundStatus;
          holder_participant_id?: string | null;
          claimed_at?: string | null;
          claim_expires_at?: string | null;
          status_version?: number;
          updated_at?: string;
        };
      };
      // Server-only, same isolation rationale as devils_plan_attempt_locks above.
      cube_attempt_locks: {
        Row: {
          id: string;
          run_id: string;
          holder_participant_id: string;
          round_index: number;
          acquired_at: string;
          expires_at: string;
          lock_version: number;
        };
        Insert: {
          id?: string;
          run_id: string;
          holder_participant_id: string;
          round_index: number;
          acquired_at?: string;
          expires_at: string;
          lock_version?: number;
        };
        Update: {
          id?: string;
          run_id?: string;
          holder_participant_id?: string;
          round_index?: number;
          acquired_at?: string;
          expires_at?: string;
          lock_version?: number;
        };
      };
      cube_attempts: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          submitted_value: number;
          result: CubeAttemptResult;
          points_delta: number;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          submitted_value: number;
          result: CubeAttemptResult;
          points_delta: number;
          submitted_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          participant_id?: string;
          submitted_value?: number;
          result?: CubeAttemptResult;
          points_delta?: number;
          submitted_at?: string;
        };
      };
      math_tower_settings: {
        Row: {
          run_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
          created_at: string;
        };
        Insert: {
          run_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
        Update: {
          run_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
          created_at?: string;
        };
      };
      math_tower_rounds: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          layer_count: number;
          blocks: MathTowerBlock[];
          target_number: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          layer_count: number;
          blocks: MathTowerBlock[];
          target_number: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          layer_count?: number;
          blocks?: MathTowerBlock[];
          target_number?: number;
          created_at?: string;
        };
      };
      // Server-only, same isolation rationale as devils_plan_round_answers above.
      math_tower_round_answers: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          display_expression: string;
          block_index_options: number[][];
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          display_expression: string;
          block_index_options: number[][];
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          display_expression?: string;
          block_index_options?: number[][];
        };
      };
      math_tower_game_state: {
        Row: {
          run_id: string;
          current_round_index: number;
          round_status: MathTowerRoundStatus;
          round_opened_at: string;
          status_version: number;
          updated_at: string;
        };
        Insert: {
          run_id: string;
          current_round_index?: number;
          round_status?: MathTowerRoundStatus;
          round_opened_at?: string;
          status_version?: number;
          updated_at?: string;
        };
        Update: {
          run_id?: string;
          current_round_index?: number;
          round_status?: MathTowerRoundStatus;
          round_opened_at?: string;
          status_version?: number;
          updated_at?: string;
        };
      };
      // Server-only, same isolation rationale as devils_plan_round_answers above.
      // Never expose a participant's own row set directly to clients --
      // it would reveal exactly which combos another participant/team
      // has solved. All client-facing reads go through aggregated
      // queries in src/lib/mathTowerGame/progress.ts.
      math_tower_answer_progress: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          answer_id: string;
          participant_id: string;
          group_id: string | null;
          points_awarded: number;
          solved_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          answer_id: string;
          participant_id: string;
          group_id?: string | null;
          points_awarded: number;
          solved_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          answer_id?: string;
          participant_id?: string;
          group_id?: string | null;
          points_awarded?: number;
          solved_at?: string;
        };
      };
      math_tower_attempts: {
        Row: {
          id: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          group_id: string | null;
          block_indices: number[];
          display_expression: string;
          result: MathTowerAttemptResult;
          points_delta: number;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          round_index: number;
          participant_id: string;
          group_id?: string | null;
          block_indices: number[];
          display_expression: string;
          result: MathTowerAttemptResult;
          points_delta: number;
          submitted_at?: string;
        };
        Update: {
          id?: string;
          run_id?: string;
          round_index?: number;
          participant_id?: string;
          group_id?: string | null;
          block_indices?: number[];
          display_expression?: string;
          result?: MathTowerAttemptResult;
          points_delta?: number;
          submitted_at?: string;
        };
      };
      // --- Room-reuse templates (quiz_id-keyed content/settings mirrors,
      // see 00000000000018) -- read/written only by each game's room-
      // creation action, never by any in-progress-game route. ---
      baseball_settings_templates: {
        Row: {
          quiz_id: string;
          digit_count: number;
          round_count: number;
          time_limit_seconds: number;
        };
        Insert: {
          quiz_id: string;
          digit_count: number;
          round_count: number;
          time_limit_seconds?: number;
        };
        Update: {
          quiz_id?: string;
          digit_count?: number;
          round_count?: number;
          time_limit_seconds?: number;
        };
      };
      baseball_round_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          mode: "manual" | "random";
          answer: string | null;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          mode: "manual" | "random";
          answer?: string | null;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          mode?: "manual" | "random";
          answer?: string | null;
        };
      };
      cube_settings_templates: {
        Row: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
        };
        Insert: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
        };
        Update: {
          quiz_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
        };
      };
      cube_round_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          mode: CubeMode;
          front_view: number[][];
          side_view: number[][];
          top_view: number[][];
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          mode: CubeMode;
          front_view: number[][];
          side_view: number[][];
          top_view: number[][];
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          mode?: CubeMode;
          front_view?: number[][];
          side_view?: number[][];
          top_view?: number[][];
        };
      };
      // Server-only, same isolation rationale as cube_round_secrets.
      cube_round_secret_templates: {
        Row: {
          quiz_id: string;
          round_index: number;
          correct_answer: number;
        };
        Insert: {
          quiz_id: string;
          round_index: number;
          correct_answer: number;
        };
        Update: {
          quiz_id?: string;
          round_index?: number;
          correct_answer?: number;
        };
      };
      devils_plan_settings_templates: {
        Row: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
        };
        Insert: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
        };
        Update: {
          quiz_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
        };
      };
      devils_plan_round_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          terms: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number: number;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          terms: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number: number;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          terms?: { operator: "+" | "-" | "*" | "/"; number: number }[];
          target_number?: number;
        };
      };
      // Server-only, same isolation rationale as devils_plan_round_answers --
      // deliberately has NO consumed_at/consumed_by_participant_id (that's
      // per-run progress state, not content).
      devils_plan_round_answer_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          display_expression: string;
          cell_index_options: number[][];
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          display_expression: string;
          cell_index_options: number[][];
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          display_expression?: string;
          cell_index_options?: number[][];
        };
      };
      math_tower_settings_templates: {
        Row: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter: boolean;
        };
        Insert: {
          quiz_id: string;
          round_count: number;
          time_limit_seconds?: number;
          correct_points: number;
          wrong_points: number;
          answer_visible_to_presenter?: boolean;
        };
        Update: {
          quiz_id?: string;
          round_count?: number;
          time_limit_seconds?: number;
          correct_points?: number;
          wrong_points?: number;
          answer_visible_to_presenter?: boolean;
        };
      };
      math_tower_round_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          layer_count: number;
          blocks: MathTowerBlock[];
          target_number: number;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          layer_count: number;
          blocks: MathTowerBlock[];
          target_number: number;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          layer_count?: number;
          blocks?: MathTowerBlock[];
          target_number?: number;
        };
      };
      // Server-only, same isolation rationale as math_tower_round_answers --
      // deliberately has NO progress-tracking columns (see
      // math_tower_answer_progress, which is per-run).
      math_tower_round_answer_templates: {
        Row: {
          id: string;
          quiz_id: string;
          round_index: number;
          display_expression: string;
          block_index_options: number[][];
        };
        Insert: {
          id?: string;
          quiz_id: string;
          round_index: number;
          display_expression: string;
          block_index_options: number[][];
        };
        Update: {
          id?: string;
          quiz_id?: string;
          round_index?: number;
          display_expression?: string;
          block_index_options?: number[][];
        };
      };
    };
  };
}
